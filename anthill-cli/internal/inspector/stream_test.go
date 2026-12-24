package inspector_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Dwight-D/anthill/anthill-cli/internal/inspector"
)

func collect(t *testing.T, ch <-chan inspector.StreamMsg) []inspector.StreamMsg {
	t.Helper()
	var out []inspector.StreamMsg
	timeout := time.After(5 * time.Second)
	for {
		select {
		case m, ok := <-ch:
			if !ok {
				return out
			}
			out = append(out, m)
		case <-timeout:
			t.Fatalf("stream channel never closed; got %d messages", len(out))
		}
	}
}

func TestStreamParses(t *testing.T) {
	var accept string
	var query string
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		accept = r.Header.Get("Accept")
		query = r.URL.RawQuery
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(200)
		_, _ = w.Write([]byte("retry: 3000\n\n" +
			": keep-alive\n\n" +
			"id: 7\nevent: harness\ndata: {\"n\":1}\n\n" +
			"id: 8\nevent: harness\ndata: {\"n\":2}\n\n" +
			"data: line1\ndata: line2\n\n" +
			"event: end\ndata: {}\n\n"))
	})
	c := newClient(t, h)
	ch, err := c.Stream(context.Background(), "bh-solo2")
	if err != nil {
		t.Fatal(err)
	}
	msgs := collect(t, ch)
	if len(msgs) != 4 {
		t.Fatalf("got %d messages, want 4 (retry and comment are not events): %+v", len(msgs), msgs)
	}
	if msgs[0].Event != "harness" || msgs[0].ID != "7" || string(msgs[0].Data) != `{"n":1}` {
		t.Errorf("msg0 = %+v", msgs[0])
	}
	if msgs[1].Event != "harness" || msgs[1].ID != "8" || string(msgs[1].Data) != `{"n":2}` {
		t.Errorf("msg1 = %+v", msgs[1])
	}
	if msgs[2].Event != "message" || string(msgs[2].Data) != "line1\nline2" {
		t.Errorf("msg2 = event %q data %q, want default event and joined data", msgs[2].Event, msgs[2].Data)
	}
	if msgs[3].Event != "end" {
		t.Errorf("msg3 = %+v, want end", msgs[3])
	}
	if !strings.Contains(accept, "text/event-stream") {
		t.Errorf("Accept = %q", accept)
	}
	if !strings.Contains(query, "run=bh-solo2") {
		t.Errorf("query = %q, want run=bh-solo2", query)
	}
}

func TestStreamNon200(t *testing.T) {
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(404)
		_, _ = w.Write([]byte(`{"error":{"code":"unknown_run","message":"no such run"}}`))
	})
	c := newClient(t, h)
	ch, err := c.Stream(context.Background(), "nope")
	if err == nil {
		t.Fatalf("expected an error, got channel %v", ch)
	}
	if _, ok := err.(*inspector.APIError); !ok {
		t.Errorf("err = %T, want *APIError", err)
	}
}

func TestStreamUnreachable(t *testing.T) {
	c, _ := inspector.New("http://127.0.0.1:1")
	_, err := c.Stream(context.Background(), "")
	if _, ok := err.(*inspector.UnreachableError); !ok {
		t.Errorf("err = %v (%T), want *UnreachableError", err, err)
	}
}

func TestStreamCancelClosesChannel(t *testing.T) {
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(200)
		w.(http.Flusher).Flush()
		<-r.Context().Done()
	})
	c := newClient(t, h)
	ctx, cancel := context.WithCancel(context.Background())
	ch, err := c.Stream(ctx, "")
	if err != nil {
		t.Fatal(err)
	}
	cancel()
	msgs := collect(t, ch)
	for _, m := range msgs {
		if m.Err != nil && ctx.Err() != nil {
			t.Errorf("a cancelled stream reported an error: %v", m.Err)
		}
	}
}
