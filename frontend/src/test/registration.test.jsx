import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import App from "../App";

function renderApp(initialPath) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>
  );
}

function registerAsPatient() {
  fireEvent.click(screen.getByRole("button", { name: /i'm the patient/i }));
  fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Jane Doe" } });
  fireEvent.change(screen.getByLabelText(/date of birth/i), { target: { value: "1990-01-01" } });
  fireEvent.change(screen.getByLabelText(/^age/i), { target: { value: "34" } });
  fireEvent.change(screen.getByLabelText(/^sex/i), { target: { value: "Female" } });
  fireEvent.click(screen.getByRole("button", { name: /start session/i }));
}

describe("registration gate", () => {
  beforeEach(() => {
    window.localStorage.clear();
    cleanup();
  });

  it("renders the home page without crashing", () => {
    renderApp("/");
    expect(screen.getAllByText(/PharmaSafe/i).length).toBeGreaterThan(0);
  });

  it("redirects an unregistered visitor from /workspace to registration", () => {
    renderApp("/workspace");
    expect(screen.getByText(/who is this session for/i)).toBeTruthy();
  });

  it("redirects an unregistered visitor from /pgx-report to registration", () => {
    renderApp("/pgx-report");
    expect(screen.getByText(/who is this session for/i)).toBeTruthy();
  });

  it("completes patient registration and lands on the originally requested page", () => {
    renderApp("/pgx-report");
    registerAsPatient();

    // registration form should be gone, replaced by the PGx upload screen
    // (the page originally requested before the redirect). The patient's
    // name legitimately appears twice now -- once in the header session
    // pill, once in the page's own "preparing this report for" line.
    expect(screen.queryByText(/who is this session for/i)).toBeNull();
    expect(screen.getByText(/upload a raw genotype file/i)).toBeTruthy();
    expect(screen.getAllByText(/jane doe/i).length).toBeGreaterThan(0);
  });

  it("does not re-prompt for registration when navigating between modules in the same session", () => {
    renderApp("/register");
    registerAsPatient();
    cleanup();

    // A fresh mount (simulating a reload/new navigation) at a different
    // gated route should NOT show the registration gate again -- context
    // rehydrates from localStorage exactly like a real browser session.
    renderApp("/workspace");
    expect(screen.queryByText(/who is this session for/i)).toBeNull();
  });

  it("clears the session and re-gates modules after New session", () => {
    renderApp("/workspace");
    registerAsPatient();
    expect(screen.getByText(/jane doe/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /new session/i }));

    // Ending a session returns to Home (not straight back into registration --
    // matches how a logout normally behaves), and the patient indicator is gone.
    expect(screen.queryByText(/jane doe/i)).toBeNull();
    expect(screen.getByRole("link", { name: /open workspace/i })).toBeTruthy();

    // The next attempt to enter a module re-triggers the gate, proving the
    // session was actually cleared and not just visually reset.
    fireEvent.click(screen.getByRole("link", { name: /open workspace/i }));
    expect(screen.getByText(/who is this session for/i)).toBeTruthy();
  });
});
