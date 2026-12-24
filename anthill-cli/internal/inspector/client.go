package inspector

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Client talks to one inspector server.
type Client struct {
	Base string
	HTTP *http.Client
}

// New validates base (http or https, with a host) and returns a client.
func New(base string) (*Client, error) {
	u, err := url.Parse(base)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return nil, fmt.Errorf("invalid --url %q: want http://host:port", base)
	}
	return &Client{Base: strings.TrimRight(base, "/"), HTTP: &http.Client{Timeout: 10 * time.Second}}, nil
}

// StartHint says how to start the server.
func StartHint() string {
	return "start it in anthill-harness/: npm run harness -- serve --runs <root>"
}

// UnreachableError is a failed connection to the server.
type UnreachableError struct {
	URL string
	Err error
}

func (e *UnreachableError) Error() string {
	return fmt.Sprintf("harness server not reachable at %s; %s", e.URL, StartHint())
}

func (e *UnreachableError) Unwrap() error { return e.Err }

// APIError is an error answer of the server.
type APIError struct {
	Status  int
	Code    string
	Message string
}

func (e *APIError) Error() string {
	if e.Message != "" {
		return e.Message
	}
	return fmt.Sprintf("HTTP %d", e.Status)
}

func (c *Client) get(ctx context.Context, path string, q url.Values, accept string, hc *http.Client) (*http.Response, error) {
	u := c.Base + path
	if len(q) > 0 {
		u += "?" + q.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	if accept != "" {
		req.Header.Set("Accept", accept)
	}
	resp, err := hc.Do(req)
	if err != nil {
		var ue *url.Error
		if errors.As(err, &ue) && ctx.Err() == nil {
			return nil, &UnreachableError{URL: c.Base, Err: err}
		}
		return nil, err
	}
	if resp.StatusCode/100 != 2 {
		defer resp.Body.Close()
		return nil, decodeAPIError(resp, u)
	}
	return resp, nil
}

func decodeAPIError(resp *http.Response, u string) error {
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	var env struct {
		Error struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if json.Unmarshal(body, &env) == nil && (env.Error.Code != "" || env.Error.Message != "") {
		return &APIError{Status: resp.StatusCode, Code: env.Error.Code, Message: env.Error.Message}
	}
	return &APIError{Status: resp.StatusCode, Code: "http",
		Message: fmt.Sprintf("HTTP %d from %s", resp.StatusCode, u)}
}

func runQuery(run string) url.Values {
	q := url.Values{}
	if run != "" {
		q.Set("run", run)
	}
	return q
}

func (c *Client) getRaw(ctx context.Context, path string, q url.Values) ([]byte, error) {
	resp, err := c.get(ctx, path, q, "", c.HTTP)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	return b, nil
}

func (c *Client) getJSON(ctx context.Context, path string, q url.Values, out any) error {
	b, err := c.getRaw(ctx, path, q)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(b, out); err != nil {
		return &APIError{Status: 200, Code: "bad_response", Message: "bad response from " + c.Base + path + ": " + err.Error()}
	}
	return nil
}

// ListRuns is /api/list_runs.
func (c *Client) ListRuns(ctx context.Context) ([]RunListItem, error) {
	var out struct {
		Runs []RunListItem `json:"runs"`
	}
	if err := c.getJSON(ctx, "/api/list_runs", nil, &out); err != nil {
		return nil, err
	}
	return out.Runs, nil
}

// View is /api/view. An empty run lets the server pick.
func (c *Client) View(ctx context.Context, run string) (*View, error) {
	var v View
	if err := c.getJSON(ctx, "/api/view", runQuery(run), &v); err != nil {
		return nil, err
	}
	return &v, nil
}

// FrameDetail is /api/frame_detail with history.
func (c *Client) FrameDetail(ctx context.Context, run, frame string) (*FrameDetail, error) {
	q := runQuery(run)
	q.Set("frame", frame)
	q.Set("history", "true")
	var d FrameDetail
	if err := c.getJSON(ctx, "/api/frame_detail", q, &d); err != nil {
		return nil, err
	}
	return &d, nil
}

// SummaryText is /api/run_summary?format=text, body verbatim.
func (c *Client) SummaryText(ctx context.Context, run string) (string, error) {
	q := runQuery(run)
	q.Set("format", "text")
	b, err := c.getRaw(ctx, "/api/run_summary", q)
	return string(b), err
}

// SummaryJSON is /api/run_summary (json).
func (c *Client) SummaryJSON(ctx context.Context, run string) (json.RawMessage, error) {
	q := runQuery(run)
	q.Set("format", "json")
	b, err := c.getRaw(ctx, "/api/run_summary", q)
	return json.RawMessage(b), err
}
