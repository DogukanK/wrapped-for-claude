//go:build !darwin && !linux && !windows

package main

import "os"

// keyMode is not done here: keys then need Enter, as typed lines.
func keyMode(*os.File) func() { return nil }
