//go:build embeddl

package main

import (
	"embed"
	"io/fs"
)

// The Vercel build (scripts/vercel-build.sh) puts the programs in dlbin/ before building the server, since a Go
// function ships only its own binary.
//
//go:embed dlbin
var dlbin embed.FS

func init() { embeddedDL, _ = fs.Sub(dlbin, "dlbin") }
