//go:build darwin || linux

package main

import (
	"os"
	"syscall"
	"unsafe"
)

// keyMode stops the terminal f from waiting for Enter and echoing what is typed, so each key arrives as it is
// pressed; Ctrl+C still interrupts. It returns what puts the terminal back, or nil if it could not change it.
func keyMode(f *os.File) func() {
	fd := f.Fd()
	var old syscall.Termios
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, fd, ioctlGetTermios, uintptr(unsafe.Pointer(&old))); e != 0 {
		return nil
	}
	t := old
	t.Lflag &^= syscall.ICANON | syscall.ECHO
	t.Cc[syscall.VMIN], t.Cc[syscall.VTIME] = 1, 0
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, fd, ioctlSetTermios, uintptr(unsafe.Pointer(&t))); e != 0 {
		return nil
	}
	return func() { syscall.Syscall(syscall.SYS_IOCTL, fd, ioctlSetTermios, uintptr(unsafe.Pointer(&old))) }
}
