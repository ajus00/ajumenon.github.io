// Shear Cutting FEM Lab desktop launcher.
//
// A single executable that carries the complete simulator (HTML, JavaScript solver, three.js)
// and serves it from 127.0.0.1 to the default browser. Nothing is installed and nothing is sent
// over the network. The program exits by itself a few seconds after the last tab is closed.
package main

import (
	"context"
	_ "embed"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"time"
)

//go:embed web/app.html
var appHTML string

var version = "dev" // set with -ldflags "-X main.version=..."

// The page reports that it is open; when the last tab is closed the launcher stops.
const heartbeat = `<script>(function(){function p(){fetch('/__alive',{cache:'no-store'}).catch(function(){})}p();setInterval(p,5000);` +
	`document.addEventListener('visibilitychange',function(){if(!document.hidden)p()});` +
	`addEventListener('pagehide',function(){try{navigator.sendBeacon('/__bye')}catch(e){}})})();</script>`

type watch struct {
	mu       sync.Mutex
	started  time.Time
	lastPing time.Time
	bye      time.Time
}

func (w *watch) ping() { w.mu.Lock(); w.lastPing = time.Now(); w.mu.Unlock() }
func (w *watch) gone() { w.mu.Lock(); w.bye = time.Now(); w.mu.Unlock() }

// shouldExit: no tab ever connected (2 min), the tab said goodbye and nothing pinged for 8 s,
// or no ping for 3 min (hidden tabs are throttled to about one timer per minute).
func (w *watch) shouldExit(now time.Time) bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.lastPing.IsZero() {
		return now.Sub(w.started) > 2*time.Minute
	}
	if !w.bye.IsZero() && w.bye.After(w.lastPing) && now.Sub(w.bye) > 8*time.Second {
		return true
	}
	return now.Sub(w.lastPing) > 3*time.Minute
}

func main() {
	port := flag.Int("port", 0, "port on 127.0.0.1 (0 picks a free port)")
	noBrowser := flag.Bool("no-browser", false, "start the server without opening a browser")
	keep := flag.Bool("keep", false, "keep running after the last tab is closed (stop with Ctrl+C)")
	showVersion := flag.Bool("version", false, "print the version and exit")
	flag.Parse()
	if *showVersion {
		fmt.Println("Shear Cutting FEM Lab", version)
		return
	}

	page := strings.Replace(appHTML, "</body>", heartbeat+"</body>", 1)
	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		fail("Could not start the local server: " + err.Error())
		os.Exit(1)
	}
	w := &watch{started: time.Now()}
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(rw http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" && r.URL.Path != "/index.html" {
			http.NotFound(rw, r)
			return
		}
		rw.Header().Set("Content-Type", "text/html; charset=utf-8")
		rw.Header().Set("Cache-Control", "no-store")
		rw.Header().Set("X-Content-Type-Options", "nosniff")
		_, _ = rw.Write([]byte(page))
	})
	mux.HandleFunc("/__alive", func(rw http.ResponseWriter, r *http.Request) { w.ping(); rw.WriteHeader(http.StatusNoContent) })
	mux.HandleFunc("/__bye", func(rw http.ResponseWriter, r *http.Request) { w.gone(); rw.WriteHeader(http.StatusNoContent) })
	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = srv.Serve(ln) }()

	url := "http://" + ln.Addr().String() + "/"
	fmt.Printf("Shear Cutting FEM Lab %s is running at %s\n", version, url)
	if *keep {
		fmt.Println("Press Ctrl+C to stop.")
	} else {
		fmt.Println("It stops by itself when you close the browser tab.")
	}
	if !*noBrowser {
		if err := openBrowser(url); err != nil {
			fail("Open this address in your browser:\n" + url)
		}
	}
	for {
		time.Sleep(2 * time.Second)
		if !*keep && w.shouldExit(time.Now()) {
			break
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}

func openBrowser(url string) error {
	switch runtime.GOOS {
	case "windows":
		return exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		return exec.Command("open", url).Start()
	default:
		return exec.Command("xdg-open", url).Start()
	}
}
