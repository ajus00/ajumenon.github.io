// The Windows app: the web app in a window of its own, with everything it needs inside one file.
//
// The program serves the page to itself on 127.0.0.1 and shows it with WebView2, the browser part of Windows.
// Nothing is loaded from the internet, and the page is not allowed to send anything out (see csp below).
package main

import (
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// web is the app as built by tools/build_desktop.py: the page, its engine, the samples, three.js and the font.
//
//go:embed all:web
var web embed.FS

// desktopJS runs before the app's code: it connects the page to this program.
//
//go:embed desktop.js
var desktopJS string

const (
	port    = 47821     // the same every time, so the page finds its saved settings again
	maxBody = 256 << 20 // largest file the page can hand over
	// the page may talk to this program only
	csp = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)

var errCancelled = errors.New("cancelled")

// A server hands the page to the window and does for it what a page cannot do by itself.
type server struct {
	file     string                                            // the STEP file the program was started with
	save     func(name string, data io.Reader) (string, error) // "Save as"; errCancelled when the user closes it
	link     func(address string) error                        // opens a web address in the user's browser
	selfTest func(report []byte)                               // receives the result of a self-test

	mu     sync.Mutex
	pages  int       // open pages, counted in browser mode only
	lastUp time.Time // when a page was open last
	addr   string
}

func init() {
	// Windows takes these from the registry, where other programs may have changed them
	for ext, t := range map[string]string{".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2"} {
		if err := mime.AddExtensionType(ext, t); err != nil {
			panic(err)
		}
	}
}

// start opens the port and serves in the background; it returns the page's address.
func (s *server) start() (string, error) {
	l, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil { // a second window, or another program on that port
		if l, err = net.Listen("tcp", "127.0.0.1:0"); err != nil {
			return "", err
		}
	}
	s.addr, s.lastUp = l.Addr().String(), time.Now()
	go func() { log.Println(http.Serve(l, s.handler())) }()
	return "http://" + s.addr + "/", nil
}

func (s *server) handler() http.Handler {
	files, err := fs.Sub(web, "web")
	if err != nil {
		panic(err)
	}
	m := http.NewServeMux()
	m.Handle("GET /", http.FileServerFS(files))
	m.HandleFunc("GET /desktop.js", s.script)
	m.HandleFunc("GET /opened.json", s.opened)
	m.HandleFunc("GET /api/alive", s.alive)
	m.HandleFunc("POST /api/save", s.saveFile)
	m.HandleFunc("POST /api/link", s.openLink)
	m.HandleFunc("POST /api/self-test", s.report)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// only our own page may ask: no other site that is open in a browser, no renamed host
		site := r.Header.Get("Sec-Fetch-Site")
		if r.Host != s.addr || (site != "" && site != "same-origin" && site != "none") {
			http.Error(w, "not allowed", http.StatusForbidden)
			return
		}
		h := w.Header()
		h.Set("Content-Security-Policy", csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cache-Control", "no-store")
		m.ServeHTTP(w, r)
	})
}

// ---------- what the page asks for ----------

// script tells the page that it runs in the app, and how to save files and open links.
func (s *server) script(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	set := map[string]any{"window": s.save != nil, "opened": s.file != "", "selfTest": s.selfTest != nil}
	b, _ := json.Marshal(set)
	fmt.Fprintf(w, "const APP = %s;\n%s", b, desktopJS)
}

func (s *server) opened(w http.ResponseWriter, _ *http.Request) {
	if s.file == "" {
		http.Error(w, "no file was given", http.StatusNotFound)
		return
	}
	b, err := os.ReadFile(s.file)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"name": filepath.Base(s.file), "step": string(b)})
}

// saveFile asks where to put a file and writes it. The answer can take minutes, so the headers go out first.
func (s *server) saveFile(w http.ResponseWriter, r *http.Request) {
	if s.save == nil || r.Header.Get("X-App") == "" {
		http.Error(w, "not allowed", http.StatusForbidden)
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	if f, ok := w.(http.Flusher); ok {
		f.Flush()
	}
	answer := map[string]any{}
	switch path, err := s.save(cleanName(r.URL.Query().Get("name")), strings.NewReader(string(data))); {
	case errors.Is(err, errCancelled):
		answer["cancelled"] = true
	case err != nil:
		answer["error"] = "The file could not be saved: " + err.Error()
	default:
		answer["path"] = path
	}
	json.NewEncoder(w).Encode(answer)
}

func (s *server) openLink(w http.ResponseWriter, r *http.Request) {
	b, _ := io.ReadAll(io.LimitReader(r.Body, 4096))
	u, err := url.Parse(string(b))
	if err != nil || r.Header.Get("X-App") == "" || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		http.Error(w, "not a web address", http.StatusBadRequest)
		return
	}
	if err := s.link(u.String()); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

func (s *server) report(w http.ResponseWriter, r *http.Request) {
	b, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if s.selfTest == nil || r.Header.Get("X-App") == "" {
		http.Error(w, "not allowed", http.StatusForbidden)
		return
	}
	s.selfTest(b)
}

// ---------- browser mode: without WebView2 the page runs in a browser window ----------

// alive holds a connection open for as long as the page is open.
func (s *server) alive(w http.ResponseWriter, r *http.Request) {
	s.count(1)
	defer s.count(-1)
	w.WriteHeader(http.StatusOK)
	if f, ok := w.(http.Flusher); ok {
		f.Flush()
	}
	<-r.Context().Done()
}

func (s *server) count(n int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pages += n
	s.lastUp = time.Now()
}

// waitClosed returns once no page has been open for a while: long enough for a slow start, then for a reload.
func (s *server) waitClosed(first, later time.Duration) {
	seen := false
	for {
		time.Sleep(200 * time.Millisecond)
		s.mu.Lock()
		open, last := s.pages > 0, s.lastUp
		s.mu.Unlock()
		if open {
			seen = true
			continue
		}
		if wait := time.Since(last); (seen && wait > later) || (!seen && wait > first) {
			return
		}
	}
}

// cleanName makes a file name Windows accepts.
func cleanName(name string) string {
	name = strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`<>:"/\|?*`, r) {
			return '-'
		}
		return r
	}, name)
	if r := []rune(name); len(r) > 120 {
		name = string(r[len(r)-120:]) // the end holds the file type
	}
	if name = strings.Trim(name, " ."); name == "" {
		name = "file"
	}
	return name
}
