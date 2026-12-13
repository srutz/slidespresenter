# Abschluss / Der Stack im Überblick

| Aufgabe | Angular | React (Seminar-Stack) |
|---|---|---|
| Komponenten, Build | Angular CLI | React + TypeScript + Vite |
| Styling, UI-Kit | SCSS, Angular Material | Tailwind CSS, shadcn/ui |
| Server State | HttpClient, RxJS | TanStack Query |
| Routing | Angular Router | TanStack Router |
| Formulare | Reactive Forms | TanStack Form + Zod |
| Client State | Services, NgRx | useState, Context, Zustand |
| Tabellen | CDK / mat-table | TanStack Table (+ Virtual) |
| i18n | @angular/localize | react-i18next, Intl |
| Tests | TestBed, Jasmine/Jest | Vitest, RTL, MSW, Playwright |

```mermaid
flowchart TD
    be[("Backend-API")] <--> api["API-Schicht<br/>http.ts, Codegen, Zod"]
    api <--> tq["TanStack Query<br/>Server State"]
    ws["WebSocket"] -.-> tq
    tq --> comp["Komponenten<br/>TS + Tailwind + shadcn/ui"]
    tr["TanStack Router<br/>URL State, Guards, Loader"] --> comp
    tr -.-> tq
    zu["Zustand<br/>Client State"] --> comp
    comp --> form["TanStack Form + Zod"]
    form --> tq
    comp --> table["TanStack Table"]
```

# Abschluss / Zusammenfassung

## Die wichtigsten Regeln

1. UI = f(State). Rendern ist ein Funktionsaufruf ohne Seiteneffekte.
2. State nie mutieren; abgeleitete Werte im Render berechnen.
3. `useEffect` nur für die Außenwelt; Daten über Query und Loader.
4. Jeder State hat genau einen Ort: Server → Query, URL → Router, Formular → Form, Rest → `useState`/Zustand.
5. Struktur nach Feature, Abhängigkeiten per Lint absichern.
6. Erst messen, dann optimieren.

## Fragen, Feedback, nächste Schritte
