package main

// Run tools/build_desktop.py --web-only once before "go test": the program holds a copy of the built page.

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

const host = "127.0.0.1:1234"

// ask sends one request to the program, as the page would unless a header says otherwise.
func ask(s *server, method, path, body string, headers ...string) *httptest.ResponseRecorder {
	s.addr = host
	r := httptest.NewRequest(method, "http://"+host+path, strings.NewReader(body))
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	r.Header.Set("X-App", "1")
	for i := 0; i < len(headers); i += 2 {
		if headers[i] == "Host" {
			r.Host = headers[i+1]
		} else {
			r.Header.Set(headers[i], headers[i+1])
		}
	}
	w := httptest.NewRecorder()
	s.handler().ServeHTTP(w, r)
	return w
}

func TestPageNeedsNothingFromTheInternet(t *testing.T) {
	w := ask(&server{}, "GET", "/", "")
	if w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/html") {
		t.Fatal(w.Code, w.Header())
	}
	if !strings.Contains(w.Header().Get("Content-Security-Policy"), "default-src 'self'") {
		t.Error("no content security policy")
	}
	html := w.Body.String()
	for _, m := range regexp.MustCompile(`<(?:script|link|img|iframe)[^>]*(?:src|href)="([^"]+)"`).FindAllStringSubmatch(html, -1) {
		if strings.Contains(m[1], "//") {
			t.Error("loaded from the internet:", m[1])
		} else if w := ask(&server{}, "GET", "/"+m[1], ""); w.Code != 200 || w.Body.Len() == 0 {
			t.Error("missing:", m[1], w.Code)
		}
	}
	if strings.Index(html, `src="desktop.js"`) > strings.Index(html, `src="js/app.js"`) {
		t.Error("desktop.js must come before the app")
	}
}

func TestOtherSitesAreRefused(t *testing.T) {
	s := &server{save: func(string, io.Reader) (string, error) { t.Error("saved"); return "", nil }}
	for _, h := range [][]string{{"Host", "evil.example"}, {"Sec-Fetch-Site", "cross-site"}, {"Sec-Fetch-Site", "same-site"}, {"X-App", ""}} {
		if w := ask(s, "POST", "/api/save?name=a.step", "x", h...); w.Code != 403 {
			t.Error(h, w.Code)
		}
	}
}

func TestSave(t *testing.T) {
	dir := t.TempDir()
	s := &server{save: func(name string, data io.Reader) (string, error) {
		b, _ := io.ReadAll(data)
		return name, os.WriteFile(filepath.Join(dir, name), b, 0o644)
	}}
	if w := ask(s, "POST", "/api/save?name=tray-strip.step", "ISO-10303-21;"); w.Code != 200 || !strings.Contains(w.Body.String(), `"path":"tray-strip.step"`) {
		t.Fatal(w.Code, w.Body)
	}
	if b, err := os.ReadFile(filepath.Join(dir, "tray-strip.step")); string(b) != "ISO-10303-21;" {
		t.Error(string(b), err)
	}
	s.save = func(string, io.Reader) (string, error) { return "", errCancelled }
	if w := ask(s, "POST", "/api/save?name=a", ""); !strings.Contains(w.Body.String(), `"cancelled":true`) {
		t.Error(w.Body)
	}
	s.save = func(string, io.Reader) (string, error) { return "", errors.New("disk full") }
	if w := ask(s, "POST", "/api/save?name=a", ""); !strings.Contains(w.Body.String(), "disk full") {
		t.Error(w.Body)
	}
}

func TestCleanName(t *testing.T) {
	for in, want := range map[string]string{"tray-strip.step": "tray-strip.step", `..\..\a/b:c.svg`: "-..-a-b-c.svg", " .. ": "file", "böjd plåt.step": "böjd plåt.step", "a\x00\n.csv": "a--.csv"} {
		if got := cleanName(in); got != want {
			t.Errorf("%q became %q, not %q", in, got, want)
		}
	}
	if got := cleanName(strings.Repeat("ö", 300) + ".step"); len([]rune(got)) != 120 || !strings.HasSuffix(got, ".step") {
		t.Error(got)
	}
}

func TestLinks(t *testing.T) {
	var opened []string
	s := &server{link: func(a string) error { opened = append(opened, a); return nil }}
	for _, a := range []string{"https://www.iso.org/standard/1.html?a=b#c", "file:///c:/windows/notepad.exe", "notepad.exe", "javascript:alert(1)", ""} {
		ask(s, "POST", "/api/link", a)
	}
	if len(opened) != 1 || opened[0] != "https://www.iso.org/standard/1.html?a=b#c" {
		t.Error(opened)
	}
}

func TestGivenFile(t *testing.T) {
	f := filepath.Join(t.TempDir(), "my part.step")
	if err := os.WriteFile(f, []byte("ISO-10303-21;\n'é'"), 0o644); err != nil {
		t.Fatal(err)
	}
	if w := ask(&server{file: f}, "GET", "/opened.json", ""); w.Code != 200 || !strings.Contains(w.Body.String(), `"name":"my part.step"`) {
		t.Error(w.Code, w.Body)
	}
	if w := ask(&server{file: f + "x"}, "GET", "/opened.json", ""); w.Code != 404 {
		t.Error(w.Code)
	}
	if w := ask(&server{file: f}, "GET", "/desktop.js", ""); !strings.Contains(w.Body.String(), `"opened":true`) {
		t.Error("the page is not told about the file")
	}
}

// Without a window of its own the program ends when the page does.
func TestEndsWithThePage(t *testing.T) {
	s := &server{}
	address, err := s.start()
	if err != nil {
		t.Fatal(err)
	}
	r, err := http.Get(address + "api/alive")
	if err != nil {
		t.Fatal(err)
	}
	ended := make(chan bool)
	go func() { s.waitClosed(10*time.Second, 300*time.Millisecond); close(ended) }()
	select {
	case <-ended:
		t.Fatal("ended while the page was open")
	case <-time.After(time.Second):
	}
	r.Body.Close()
	select {
	case <-ended:
	case <-time.After(5 * time.Second):
		t.Fatal("still running after the page was closed")
	}
}
