// Redis storage over the Upstash REST API, used instead of the data folder when KV_REST_API_URL and
// KV_REST_API_TOKEN are set (as the Vercel Marketplace sets them). Plain HTTP, so no client library.
package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

type redisREST struct {
	url, token string
	client     *http.Client
}

func redisFromEnv() *redisREST {
	url, token := os.Getenv("KV_REST_API_URL"), os.Getenv("KV_REST_API_TOKEN")
	if url == "" || token == "" {
		return nil
	}
	return &redisREST{url: strings.TrimRight(url, "/"), token: token, client: &http.Client{Timeout: 5 * time.Second}}
}

type redisReply struct {
	Result json.RawMessage `json:"result"`
	Error  string          `json:"error"`
}

func (r *redisREST) post(path string, body any, out any) error {
	b, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequest(http.MethodPost, r.url+path, bytes.NewReader(b))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+r.token)
	res, err := r.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if err := json.NewDecoder(res.Body).Decode(out); err != nil {
		return fmt.Errorf("redis: http %d: %w", res.StatusCode, err)
	}
	return nil
}

// do runs one command and returns its raw result; a missing key gives "null".
func (r *redisREST) do(cmd ...string) (json.RawMessage, error) {
	var rep redisReply
	if err := r.post("", cmd, &rep); err != nil {
		return nil, err
	}
	if rep.Error != "" {
		return nil, errors.New("redis: " + rep.Error)
	}
	return rep.Result, nil
}

// multi runs the commands as one transaction.
func (r *redisREST) multi(cmds ...[]string) error {
	var reps []redisReply
	if err := r.post("/multi-exec", cmds, &reps); err != nil {
		return err
	}
	for _, rep := range reps {
		if rep.Error != "" {
			return errors.New("redis: " + rep.Error)
		}
	}
	return nil
}

// incr adds one to key, which expires after ttl, and returns the new count.
func (r *redisREST) incr(key string, ttl time.Duration) (int, error) {
	var reps []redisReply
	if err := r.post("/multi-exec", [][]string{{"INCR", key}, {"EXPIRE", key, strconv.Itoa(int(ttl / time.Second))}}, &reps); err != nil {
		return 0, err
	}
	if len(reps) != 2 || reps[0].Error != "" {
		return 0, fmt.Errorf("redis: incr: %v", reps)
	}
	var n int
	err := json.Unmarshal(reps[0].Result, &n)
	return n, err
}

func (r *redisREST) getString(key string) (string, error) {
	res, err := r.do("GET", key)
	if err != nil {
		return "", err
	}
	var s *string
	if err := json.Unmarshal(res, &s); err != nil {
		return "", err
	}
	if s == nil {
		return "", os.ErrNotExist
	}
	return *s, nil
}

func (r *redisREST) values(hash string) []string {
	res, err := r.do("HVALS", hash)
	var out []string
	if err == nil {
		err = json.Unmarshal(res, &out)
	}
	if err != nil {
		log.Printf("redis: %v", err)
	}
	return out
}

const (
	actHash = "wrapped:act" // id -> activity, for percentiles
	clsHash = "wrapped:cls" // id -> class, for the class share
)

// redisStore keeps each share under "share:<id>" and the two indexes as hashes.
type redisStore struct{ r *redisREST }

func (st *redisStore) get(id string) (*Share, error) {
	if !idRe.MatchString(id) {
		return nil, os.ErrNotExist
	}
	raw, err := st.r.getString("share:" + id)
	if err != nil {
		return nil, err
	}
	var s Share
	if err := json.Unmarshal([]byte(raw), &s); err != nil {
		return nil, err
	}
	return &s, nil
}

func (st *redisStore) put(id string, s *Share) error {
	b, err := json.Marshal(s)
	if err != nil {
		return err
	}
	return st.r.multi(
		[]string{"SET", "share:" + id, string(b)},
		[]string{"HSET", actHash, id, strconv.Itoa(s.activity())},
		[]string{"HSET", clsHash, id, s.Persona},
	)
}

func (st *redisStore) del(id string) error {
	return st.r.multi([]string{"DEL", "share:" + id}, []string{"HDEL", actHash, id}, []string{"HDEL", clsHash, id})
}

// shortcut: percentile and classShare read the whole index per request; fine for thousands of cards,
// switch to sorted sets if it grows past that.
func (st *redisStore) percentile(activity int) (pct int, total int) {
	vals := st.r.values(actHash)
	if len(vals) == 0 {
		return 0, 0
	}
	below := 0
	for _, v := range vals {
		if a, _ := strconv.Atoi(v); a < activity {
			below++
		}
	}
	return below * 100 / len(vals), len(vals)
}

func (st *redisStore) classShare(class string) int {
	vals := st.r.values(clsHash)
	if len(vals) == 0 || class == "" {
		return 0
	}
	n := 0
	for _, c := range vals {
		if c == class {
			n++
		}
	}
	return (n*100 + len(vals)/2) / len(vals)
}

func (st *redisStore) count() int {
	res, err := st.r.do("HLEN", actHash)
	n := 0
	if err == nil {
		err = json.Unmarshal(res, &n)
	}
	if err != nil {
		log.Printf("redis: %v", err)
	}
	return n
}

// redisBlobs keeps phone-link bytes (base64, since the REST API is JSON) and lets Redis expire them.
// shortcut: no blobMaxCount cap here; the Redis plan's size limit is the cap.
type redisBlobs struct{ r *redisREST }

func (b *redisBlobs) put(data []byte) (string, error) {
	id := randString(12)
	_, err := b.r.do("SET", "blob:"+id, base64.StdEncoding.EncodeToString(data), "EX", strconv.Itoa(int(blobTTL.Seconds())), "NX")
	return id, err
}

func (b *redisBlobs) get(id string) ([]byte, error) {
	if !blobIDRe.MatchString(id) {
		return nil, os.ErrNotExist
	}
	raw, err := b.r.getString("blob:" + id)
	if err != nil {
		return nil, err
	}
	return base64.StdEncoding.DecodeString(raw)
}
