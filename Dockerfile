FROM golang:1.24-alpine AS build
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -mod=vendor -trimpath -ldflags="-s -w" -o /wrapped .

FROM scratch
COPY --from=build /wrapped /wrapped
USER 65534:65534
VOLUME /data
EXPOSE 8787
ENTRYPOINT ["/wrapped", "-addr", "0.0.0.0:8787", "-data", "/data"]
