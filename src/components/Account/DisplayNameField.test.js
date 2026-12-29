import { fireEvent, render, screen } from "@testing-library/react";
import i18n from "../../i18n";
import { authFetch } from "./authSession";
import DisplayNameField from "./DisplayNameField";

jest.mock("./authSession", () => ({ authFetch: jest.fn() }));

const ENGLISH = /display name|shown as|leave empty|save|could not|must be|cannot/i;
const answer = (body, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 400, json: () => Promise.resolve(body) });

beforeEach(async () => {
  await i18n.changeLanguage("pl");
  authFetch.mockReset();
  authFetch.mockImplementation((url, init) =>
    init?.method === "PUT" ? answer(JSON.parse(init.body)) : answer({ displayName: "" }));
});
afterEach(() => i18n.changeLanguage("en"));

const type = (value) => fireEvent.change(screen.getByLabelText("Nazwa wyświetlana"), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));

test("a Polish site shows the block in Polish", async () => {
  const { container } = render(<DisplayNameField />);
  expect(await screen.findByText("Nazwa wyświetlana")).toBeInTheDocument();
  expect(screen.getByPlaceholderText("np. Jan K")).toBeInTheDocument();
  expect(container.textContent).not.toMatch(ENGLISH);
});

test.each([["a", "Nazwa wyświetlana musi mieć co najmniej 2 znaki."], ["ja@example.com", "Nazwa wyświetlana nie może zawierać znaku „@”."]])(
  "rejects %s in Polish, without a request", async (name, message) => {
    render(<DisplayNameField />);
    await screen.findByText("Nazwa wyświetlana");
    type(name);
    save();
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(authFetch).toHaveBeenCalledTimes(1);
  });

test("confirms the save in Polish", async () => {
  render(<DisplayNameField />);
  await screen.findByText("Nazwa wyświetlana");
  type("Jan K");
  save();
  expect(await screen.findByRole("alert")).toHaveTextContent("Nazwa wyświetlana została zapisana.");
});

test("a server refusal does not leak the server's English text", async () => {
  render(<DisplayNameField />);
  await screen.findByText("Nazwa wyświetlana");
  authFetch.mockImplementation(() => answer({ error: "Display name cannot contain control characters." }, false));
  type("Jan K");
  save();
  expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać nazwy wyświetlanej. Spróbuj ponownie.");
});
