//go:build !windows

// On Linux and macOS the same app opens in a browser window. Handy for trying the desktop version while working on it.
package main

import (
	"flag"
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"time"
)

func main() {
	quiet := flag.Bool("no-open", false, "print the address instead of opening a browser")
	flag.Parse()
	open := func(address string) error {
		if runtime.GOOS == "darwin" {
			return exec.Command("open", address).Start()
		}
		return exec.Command("xdg-open", address).Start()
	}
	s := &server{file: flag.Arg(0), link: open}
	address, err := s.start()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println(address)
	if !*quiet {
		if err := open(address); err != nil {
			fmt.Fprintln(os.Stderr, "open the address above in a browser:", err)
		}
	}
	s.waitClosed(2*time.Minute, 10*time.Second)
}
