package main

import (
	"os"
	"syscall"
)

var setConsoleMode = syscall.NewLazyDLL("kernel32.dll").NewProc("SetConsoleMode")

// keyMode turns off line input and echo on the console f, so each key arrives as it is pressed; Ctrl+C still
// interrupts. It returns what puts the console back, or nil if it could not change it.
func keyMode(f *os.File) func() {
	h := syscall.Handle(f.Fd())
	var old uint32
	if syscall.GetConsoleMode(h, &old) != nil {
		return nil
	}
	const lineInput, echoInput = 0x2, 0x4
	if r, _, _ := setConsoleMode.Call(uintptr(h), uintptr(old&^(lineInput|echoInput))); r == 0 {
		return nil
	}
	return func() { setConsoleMode.Call(uintptr(h), uintptr(old)) }
}
