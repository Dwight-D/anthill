package inspector

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
)

// StreamMsg is one server-sent event, or a read error.
type StreamMsg struct {
	Event, ID string
	Data      json.RawMessage
	Err       error
}

// Stream opens /api/stream (new events only). A connect error is an
// *UnreachableError and a non-200 status an *APIError, both returned before a
// channel exists. The channel closes on EOF, error or ctx cancel.
func (c *Client) Stream(ctx context.Context, run string) (<-chan StreamMsg, error) {
	resp, err := c.get(ctx, "/api/stream", runQuery(run), "text/event-stream", &http.Client{})
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		return nil, &APIError{Status: resp.StatusCode, Code: "http", Message: "unexpected stream status " + resp.Status}
	}
	ch := make(chan StreamMsg, 16)
	go func() {
		defer close(ch)
		defer resp.Body.Close()
		send := func(m StreamMsg) bool {
			select {
			case ch <- m:
				return true
			case <-ctx.Done():
				return false
			}
		}
		r := bufio.NewReader(resp.Body)
		var id, event string
		var data []string
		have := false
		for {
			line, err := r.ReadString('\n')
			if err != nil {
				if ctx.Err() == nil && err != io.EOF {
					send(StreamMsg{Err: err})
				}
				return
			}
			line = strings.TrimRight(line, "\r\n")
			switch {
			case line == "":
				if have {
					ev := event
					if ev == "" {
						ev = "message"
					}
					if !send(StreamMsg{Event: ev, ID: id, Data: json.RawMessage(strings.Join(data, "\n"))}) {
						return
					}
				}
				event, data, have = "", nil, false
			case strings.HasPrefix(line, ":"), strings.HasPrefix(line, "retry:"):
			default:
				name, val, _ := strings.Cut(line, ":")
				val = strings.TrimPrefix(val, " ")
				switch name {
				case "id":
					id = val
				case "event":
					event, have = val, true
				case "data":
					data, have = append(data, val), true
				}
			}
		}
	}()
	return ch, nil
}
