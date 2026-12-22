package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
	"unicode/utf16"
	"unsafe"

	"github.com/wailsapp/go-webview2/pkg/edge"
	"github.com/wailsapp/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const title = "Sheet metal feasibility checker"

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	gdi32    = windows.NewLazySystemDLL("gdi32.dll")
	dwmapi   = windows.NewLazySystemDLL("dwmapi.dll")
	comdlg32 = windows.NewLazySystemDLL("comdlg32.dll")

	registerClassEx      = user32.NewProc("RegisterClassExW")
	createWindowEx       = user32.NewProc("CreateWindowExW")
	defWindowProc        = user32.NewProc("DefWindowProcW")
	destroyWindow        = user32.NewProc("DestroyWindow")
	showWindow           = user32.NewProc("ShowWindow")
	setWindowPos         = user32.NewProc("SetWindowPos")
	getClientRect        = user32.NewProc("GetClientRect")
	setForegroundWindow  = user32.NewProc("SetForegroundWindow")
	getMessage           = user32.NewProc("GetMessageW")
	translateMessage     = user32.NewProc("TranslateMessage")
	dispatchMessage      = user32.NewProc("DispatchMessageW")
	postMessage          = user32.NewProc("PostMessageW")
	postQuitMessage      = user32.NewProc("PostQuitMessage")
	loadImage            = user32.NewProc("LoadImageW")
	loadCursor           = user32.NewProc("LoadCursorW")
	getDpiForSystem      = user32.NewProc("GetDpiForSystem")
	systemParametersInfo = user32.NewProc("SystemParametersInfoW")
	createSolidBrush     = gdi32.NewProc("CreateSolidBrush")
	setWindowAttribute   = dwmapi.NewProc("DwmSetWindowAttribute")
	getSaveFileName      = comdlg32.NewProc("GetSaveFileNameW")
	dialogError          = comdlg32.NewProc("CommDlgExtendedError")
)

const (
	wmDestroy       = 0x0002
	wmMove          = 0x0003
	wmSize          = 0x0005
	wmSetFocus      = 0x0007
	wmClose         = 0x0010
	wmSettingChange = 0x001A
	wmGetMinMaxInfo = 0x0024
	wmDpiChanged    = 0x02E0
)

type point struct{ x, y int32 }
type rect struct{ left, top, right, bottom int32 }
type message struct {
	hwnd    uintptr
	message uint32
	wParam  uintptr
	lParam  uintptr
	time    uint32
	pt      point
	private uint32
}
type windowClass struct {
	size, style                        uint32
	proc                               uintptr
	clsExtra, wndExtra                 int32
	instance, icon, cursor, background uintptr
	menuName, className                *uint16
	iconSm                             uintptr
}

func init() { runtime.LockOSThread() } // a window belongs to the thread that made it

func main() {
	test := flag.String("self-test", "", "go through a sample part, save its files and a report in this `folder`, then exit")
	browser := flag.Bool("browser", false, "run in a browser window instead of a window of its own")
	flag.CommandLine.Init("SheetMetalChecker", flag.ContinueOnError)
	flag.CommandLine.SetOutput(io.Discard) // a program with a window has no console
	if err := flag.CommandLine.Parse(os.Args[1:]); err != nil {
		box("This option is not known: "+err.Error(), windows.MB_ICONWARNING)
		os.Exit(2)
	}
	data := filepath.Join(os.Getenv("LOCALAPPDATA"), "SheetMetalChecker")
	_ = os.MkdirAll(data, 0o755)
	if f, err := os.Create(filepath.Join(data, "last-run.log")); err == nil {
		log.SetOutput(f)
	}

	s := &server{file: flag.Arg(0), link: openLink}
	if s.file != "" {
		if abs, err := filepath.Abs(s.file); err == nil {
			s.file = abs
		}
	}
	version, err := webviewloader.GetAvailableCoreWebView2BrowserVersionString("")
	log.Printf("WebView2 runtime %q, error %v", version, err)
	inWindow := version != "" && err == nil && !*browser
	app := &window{data: data}
	if inWindow {
		s.save = app.saveAs
	}
	if *test != "" {
		selfTest(s, app, *test, version)
	}
	address, err := s.start()
	if err != nil {
		box("The app could not start: "+err.Error(), windows.MB_ICONERROR)
		os.Exit(1)
	}
	log.Println("serving", address)
	if inWindow {
		app.failed = func(err error) { // the runtime is there but does not work: go on in a browser window
			log.Println("WebView2:", err)
			s.save = nil
			inBrowser(s, address, data)
			os.Exit(0)
		}
		app.run(address)
		return
	}
	inBrowser(s, address, data)
}

// ---------- the window ----------

type window struct {
	hwnd   uintptr
	view   *edge.Chromium
	ready  bool
	data   string      // the folder for settings and the browser part's own files
	failed func(error) // called when the window cannot be made; does not return
}

var theWindow *window // the window procedure gets no other way to it

func (a *window) run(address string) {
	theWindow = a
	var module windows.Handle
	_ = windows.GetModuleHandleEx(0, nil, &module)
	icon := func(size uintptr) uintptr {
		h, _, _ := loadImage.Call(uintptr(module), 1, 1, size, size, 0x8000)
		return h
	}
	arrow, _, _ := loadCursor.Call(0, 32512)
	back := uint32(0xFFFFFF)
	if darkMode() {
		back = 0x0F0C0B
	}
	brush, _, _ := createSolidBrush.Call(uintptr(back))
	scale := float64(systemDPI()) / 96
	name := utf16Ptr("SheetMetalChecker")
	wc := windowClass{proc: windows.NewCallback(windowProc), instance: uintptr(module), icon: icon(uintptr(32 * scale)), iconSm: icon(uintptr(16 * scale)), cursor: arrow, background: brush, className: name}
	wc.size = uint32(unsafe.Sizeof(wc))
	if r, _, err := registerClassEx.Call(uintptr(unsafe.Pointer(&wc))); r == 0 {
		a.failed(fmt.Errorf("window class: %w", err))
	}
	// as large as the screen allows, up to a comfortable size, in the middle
	area := rect{0, 0, 1366, 728}
	systemParametersInfo.Call(0x0030, 0, uintptr(unsafe.Pointer(&area)), 0)
	w, h := min(area.right-area.left, int32(1440*scale)), min(area.bottom-area.top, int32(960*scale))
	x, y := area.left+(area.right-area.left-w)/2, area.top+(area.bottom-area.top-h)/2
	hwnd, _, err := createWindowEx.Call(0, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(utf16Ptr(title))), 0x00CF0000, uintptr(x), uintptr(y), uintptr(w), uintptr(h), 0, 0, uintptr(module), 0)
	if hwnd == 0 {
		a.failed(fmt.Errorf("window: %w", err))
	}
	a.hwnd = hwnd
	titleBar(hwnd)
	showWindow.Call(hwnd, 1)
	setForegroundWindow.Call(hwnd)

	a.view = edge.NewChromium()
	a.view.DataPath = filepath.Join(a.data, "WebView2")
	a.view.SetErrorCallback(func(err error) {
		if !a.ready {
			a.failed(err)
		}
		log.Println("WebView2:", err)
	})
	a.view.ProcessFailedCallback = func(_ *edge.ICoreWebView2, args *edge.ICoreWebView2ProcessFailedEventArgs) {
		kind, _ := args.GetProcessFailedKind()
		log.Println("WebView2: a process ended, kind", kind)
		if kind == edge.COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED { // the others start again by themselves
			box("The app has stopped working. Please start it again.", windows.MB_ICONERROR)
			os.Exit(1)
		}
	}
	a.view.Embed(hwnd)
	if c := a.view.GetController(); c == nil {
		a.failed(errors.New("the browser part did not start"))
	} else if c3 := c.GetICoreWebView2Controller3(); c3 != nil {
		_ = c3.PutShouldDetectMonitorScaleChanges(true) // sharp on every monitor the window is moved to
	}
	if set, err := a.view.GetSettings(); err == nil {
		_ = set.PutIsStatusBarEnabled(false)
	}
	if darkMode() {
		a.view.SetBackgroundColour(0x0B, 0x0C, 0x0F, 255)
	}
	a.ready = true
	a.fit()
	a.view.Navigate(address)
	a.focus()

	var m message
	for {
		if r, _, _ := getMessage.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0); int32(r) <= 0 {
			return
		}
		translateMessage.Call(uintptr(unsafe.Pointer(&m)))
		dispatchMessage.Call(uintptr(unsafe.Pointer(&m)))
	}
}

// fit makes the page fill the window. Errors do not matter: a minimized window has no room, for example.
func (a *window) fit() {
	var r rect
	getClientRect.Call(a.hwnd, uintptr(unsafe.Pointer(&r)))
	_ = a.view.GetController().PutBounds(edge.Rect{Left: r.left, Top: r.top, Right: r.right, Bottom: r.bottom})
}

func (a *window) focus() {
	_ = a.view.GetController().MoveFocus(edge.COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC)
}

func windowProc(hwnd, msg, wParam, lParam uintptr) uintptr {
	a := theWindow
	ready := a != nil && a.ready
	switch msg {
	case wmSize:
		if ready {
			a.fit()
		}
	case wmMove:
		if ready {
			_ = a.view.NotifyParentWindowPositionChanged()
		}
	case wmSetFocus:
		if ready {
			a.focus()
		}
	case wmDpiChanged: // the window came to a monitor with another scale; lParam is the place Windows suggests
		r := at[rect](lParam)
		setWindowPos.Call(hwnd, 0, uintptr(r.left), uintptr(r.top), uintptr(r.right-r.left), uintptr(r.bottom-r.top), 0x0014)
	case wmGetMinMaxInfo: // [reserved, max size, max position, min size, max size while dragging]
		at[[5]point](lParam)[3] = point{420, 480}
	case wmSettingChange:
		titleBar(hwnd)
	case wmClose:
		if !ready { // closed while the browser part was still starting
			os.Exit(0)
		}
		destroyWindow.Call(hwnd)
	case wmDestroy:
		a.view.ShuttingDown()
		postQuitMessage.Call(0)
	default:
		r, _, _ := defWindowProc.Call(hwnd, msg, wParam, lParam)
		return r
	}
	return 0
}

// at reads the structure a message points to.
func at[T any](p uintptr) *T { return *(**T)(unsafe.Pointer(&p)) }

func systemDPI() uint32 {
	if getDpiForSystem.Find() == nil {
		if d, _, _ := getDpiForSystem.Call(); d != 0 {
			return uint32(d)
		}
	}
	return 96
}

func darkMode() bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Themes\Personalize`, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	v, _, err := k.GetIntegerValue("AppsUseLightTheme")
	return err == nil && v == 0
}

// titleBar makes the title bar dark when Windows is dark, like the page.
func titleBar(hwnd uintptr) {
	on := uint32(0)
	if darkMode() {
		on = 1
	}
	if setWindowAttribute.Find() == nil {
		setWindowAttribute.Call(hwnd, 20, uintptr(unsafe.Pointer(&on)), 4)
	}
}

// ---------- "Save as" ----------

type saveDialog struct {
	size                      uint32
	owner, instance           uintptr
	filter, customFilter      *uint16
	maxCustomFilter, filterNo uint32
	file                      *uint16
	maxFile                   uint32
	fileTitle                 *uint16
	maxFileTitle              uint32
	initialDir, title         *uint16
	flags                     uint32
	fileOffset, fileExtension uint16
	defaultExtension          *uint16
	customData, hook          uintptr
	templateName              *uint16
	reserved                  uintptr
	reserved2, flagsEx        uint32
}

var kinds = map[string]string{"step": "STEP file", "svg": "SVG drawing", "dxf": "DXF drawing", "csv": "Table (CSV)", "json": "JSON data", "html": "Report (web page)"}

// saveAs shows the dialog and writes the file. It runs on a thread of its own, so the window keeps painting.
func (a *window) saveAs(name string, data io.Reader) (string, error) {
	type result struct {
		path string
		err  error
	}
	done := make(chan result)
	go func() {
		runtime.LockOSThread() // not unlocked: the thread ends with the dialog
		_ = windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED)
		path, err := askWhere(a.hwnd, name)
		done <- result{path, err}
	}()
	r := <-done
	if r.err != nil {
		return "", r.err
	}
	return r.path, writeFile(r.path, data)
}

func askWhere(owner uintptr, name string) (string, error) {
	ext := strings.ToLower(strings.TrimPrefix(filepath.Ext(name), "."))
	kind := kinds[ext]
	if kind == "" {
		kind = strings.ToUpper(ext) + " file"
	}
	// pairs of name and pattern, each ended by a zero, the list by another one
	filter := utf16.Encode([]rune(fmt.Sprintf("%s (*.%s)\x00*.%s\x00All files\x00*.*\x00\x00", kind, ext, ext)))
	path := make([]uint16, 32768)
	copy(path, utf16.Encode([]rune(name)))
	d := saveDialog{owner: owner, filter: &filter[0], filterNo: 1, file: &path[0], maxFile: uint32(len(path)), defaultExtension: utf16Ptr(ext), title: utf16Ptr("Save as")}
	d.size = uint32(unsafe.Sizeof(d))
	d.flags = 0x2 | 0x4 | 0x8 | 0x800 | 0x80000 // ask before overwriting, no read-only box, keep the folder, path must exist, explorer style
	r, _, _ := getSaveFileName.Call(uintptr(unsafe.Pointer(&d)))
	runtime.KeepAlive(filter)
	if r == 0 {
		if code, _, _ := dialogError.Call(); code != 0 {
			return "", fmt.Errorf("the dialog failed (%#x)", code)
		}
		return "", errCancelled
	}
	return windows.UTF16ToString(path), nil
}

func writeFile(path string, data io.Reader) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	if _, err = io.Copy(f, data); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

// ---------- without WebView2 ----------

// inBrowser shows the page in a plain Edge window, or in the user's browser, until it is closed.
func inBrowser(s *server, address, data string) {
	if exe := findEdge(); exe != "" && exec.Command(exe, "--app="+address, "--user-data-dir="+filepath.Join(data, "Edge"), "--no-first-run", "--no-default-browser-check").Start() == nil {
		log.Println("in an Edge window")
	} else if err := openLink(address); err != nil {
		box("This app needs Microsoft Edge or its WebView2 runtime. Install the runtime from https://developer.microsoft.com/microsoft-edge/webview2 and start the app again.\n\n"+err.Error(), windows.MB_ICONERROR)
		os.Exit(1)
	}
	s.waitClosed(2*time.Minute, 10*time.Second)
}

func findEdge() string {
	for _, root := range []registry.Key{registry.LOCAL_MACHINE, registry.CURRENT_USER} {
		if k, err := registry.OpenKey(root, `SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe`, registry.QUERY_VALUE); err == nil {
			p, _, err := k.GetStringValue("")
			k.Close()
			if _, statErr := os.Stat(p); err == nil && statErr == nil {
				return p
			}
		}
	}
	for _, v := range []string{"ProgramFiles(x86)", "ProgramFiles"} {
		if p := filepath.Join(os.Getenv(v), `Microsoft\Edge\Application\msedge.exe`); os.Getenv(v) != "" {
			if _, err := os.Stat(p); err == nil {
				return p
			}
		}
	}
	return ""
}

func openLink(address string) error {
	return windows.ShellExecute(0, utf16Ptr("open"), utf16Ptr(address), nil, nil, windows.SW_SHOWNORMAL)
}

// ---------- self-test ----------

// selfTest makes the program save without asking, write what the page reports to a folder, and close.
func selfTest(s *server, a *window, dir, version string) {
	dir, _ = filepath.Abs(dir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		os.Exit(2)
	}
	if s.save != nil {
		s.save = func(name string, data io.Reader) (string, error) {
			p := filepath.Join(dir, name)
			return p, writeFile(p, data)
		}
	}
	s.selfTest = func(report []byte) {
		var r map[string]any
		_ = json.Unmarshal(report, &r)
		r["webview2"], r["in_window"] = version, s.save != nil
		b, _ := json.MarshalIndent(r, "", " ")
		_ = os.WriteFile(filepath.Join(dir, "self-test.json"), b, 0o644)
		if errs, _ := r["errors"].([]any); len(errs) > 0 {
			os.Exit(1)
		}
		if a.hwnd == 0 {
			os.Exit(0)
		}
		postMessage.Call(a.hwnd, wmClose, 0, 0)
	}
}

// ---------- small things ----------

func utf16Ptr(s string) *uint16 { p, _ := windows.UTF16PtrFromString(s); return p }
func box(text string, icon uint32) {
	_, _ = windows.MessageBox(0, utf16Ptr(text), utf16Ptr(title), icon)
}
