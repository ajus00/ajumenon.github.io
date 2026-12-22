package main

import (
	"errors"
	"path/filepath"
	"runtime"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// The "Save as" window opens with the proposed name in a folder that Windows chooses, and gives back the place or
// says that it was cancelled.
func TestSaveDialog(t *testing.T) {
	const wmCommand, ok, cancel = 0x0111, 1, 2
	findWindow := user32.NewProc("FindWindowW")
	const want = "böjd plåt-strip.step"
	for _, button := range []uintptr{ok, cancel} {
		type answer struct {
			path string
			err  error
		}
		done := make(chan answer, 1)
		go func() {
			runtime.LockOSThread()
			_ = windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED)
			path, err := askWhere(0, want)
			done <- answer{path, err}
		}()
		var a answer
		for start, waiting := time.Now(), true; waiting; {
			select {
			case a = <-done:
				waiting = false
			case <-time.After(500 * time.Millisecond):
				if h, _, _ := findWindow.Call(0, uintptr(unsafe.Pointer(utf16Ptr("Save as")))); h != 0 {
					postMessage.Call(h, wmCommand, button, 0)
				} else if time.Since(start) > 20*time.Second {
					t.Fatal("no dialog")
				}
			}
		}
		if button == ok && (a.err != nil || filepath.Base(a.path) != want || !filepath.IsAbs(a.path)) {
			t.Errorf("saved to %q, error %v", a.path, a.err)
		}
		if button == cancel && !errors.Is(a.err, errCancelled) {
			t.Errorf("cancelled, but got %q, %v", a.path, a.err)
		}
	}
}
