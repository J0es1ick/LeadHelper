package main

import (
	"context"
	"leadhelper/internal/adapters/httpapi"
	"leadhelper/internal/adapters/integrations"
	"leadhelper/internal/adapters/storage"
	"leadhelper/internal/application"
	"leadhelper/internal/domain"
	"leadhelper/internal/ports"
	"path/filepath"
	"sync"
	"time"
)

func personalContextFactory(static string) httpapi.ContextFactory {
	return func(parent context.Context, id, name, dir string) (httpapi.ContextRuntime, error) {
		seed := domain.State{Version: 1, Settings: domain.Settings{Name: "Вы", Workspace: name, Access: domain.AccessSettings{Role: "contributor", Profession: "other"}, Modules: map[string]bool{"planner": true, "backlog": true, "team": true, "projects": true, "notes": true, "reports": true, "mail": true, "jira": true, "bitrix": true, "confluence": true}}}
		repo, e := storage.OpenSQLite(filepath.Join(dir, "workspace.sqlite"), "", seed)
		if e != nil {
			return httpapi.ContextRuntime{}, e
		}
		vault := storage.Secrets{Path: filepath.Join(dir, "integration-secrets.bin")}
		raw, e := vault.Load()
		if e != nil {
			repo.Close()
			return httpapi.ContextRuntime{}, e
		}
		hub, e := integrations.NewHub(nil, raw, vault.Save)
		if e != nil {
			repo.Close()
			return httpapi.ContextRuntime{}, e
		}
		service := application.New(repo, map[string]ports.TaskSource{"jira": integrations.LiveJira{Hub: hub}}, integrations.LiveMail{Hub: hub}).WithBlobs(&storage.Blobs{Directory: filepath.Join(dir, "mail-blobs")}).WithWorkspace(integrations.LiveBitrix{Hub: hub}, integrations.LiveConfluence{Hub: hub}, hub)
		service.WithProjectSource(integrations.LiveProjectSheets{Hub: hub})
		ctx, cancel := context.WithCancel(parent)
		var wg sync.WaitGroup
		wg.Add(3)
		go func() { defer wg.Done(); service.RunMailWorker(ctx, 20*time.Second) }()
		go func() { defer wg.Done(); service.RunWorkspaceWorker(ctx) }()
		go func() { defer wg.Done(); service.RunProjectWorker(ctx) }()
		return httpapi.ContextRuntime{Handler: httpapi.New(service, static), Close: func() { cancel(); service.StopExports(); wg.Wait(); repo.Close() }}, nil
	}
}
