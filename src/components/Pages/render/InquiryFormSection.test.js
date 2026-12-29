import { act, fireEvent, render, screen } from "@testing-library/react";
import SectionRenderer from "./SectionRenderer";
import internal from "./contract/fixtures/inquiryForm.json";
import external from "./contract/fixtures/inquiryFormExternal.json";

const answer = (status, body) => { global.fetch = jest.fn(() => Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body) })); };
const submit = async () => {
  await act(async () => { fireEvent.submit(screen.getByRole("button", { name: "SEND" }).closest("form")); });
};
const show = () => {
  render(<SectionRenderer sections={[internal.section]} slug="my page" />);
  fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Jan" } });
  fireEvent.change(screen.getByLabelText("For whom"), { target: { value: "Group" } });
};

test("sends the fields shown, then thanks", async () => {
  answer(204);
  show();
  fireEvent.click(screen.getByRole("checkbox"));
  await submit();
  const [url, options] = global.fetch.mock.calls[0];
  expect(url).toMatch(/\/pages\/my%20page\/inquiries$/);
  expect(JSON.parse(options.body)).toEqual({
    sectionId: "signup", website: "", fullName: "Jan", email: "", peopleCount: "", audience: "Group", message: "", consent: "true",
  });
  expect(screen.getByRole("status")).toHaveTextContent("Thanks");
  expect(screen.queryByRole("button")).toBeNull();
});

test("the API's error codes land on their fields and the typed values stay", async () => {
  answer(400, { errors: { email: "email", consent: "consent" } });
  show();
  await submit();
  expect(screen.getByRole("alert")).toHaveTextContent("Please correct the marked fields.");
  const email = screen.getByLabelText(/E-mail/);
  expect(email).toHaveAttribute("aria-invalid", "true");
  expect(document.getElementById(email.getAttribute("aria-describedby"))).toHaveTextContent("Enter a valid email address.");
  expect(email).toHaveFocus();
  expect(screen.getByText("Consent is required.")).toBeInTheDocument();
  expect(screen.getByLabelText(/Name/)).toHaveValue("Jan");
});

test("too many attempts, and a server that does not answer", async () => {
  answer(429);
  show();
  await submit();
  expect(screen.getByRole("alert")).toHaveTextContent("Too many attempts");
  global.fetch = jest.fn(() => Promise.reject(new Error("offline")));
  await submit();
  expect(screen.getByRole("alert")).toHaveTextContent("could not be sent");
});

test("external mode has a button and no form", () => {
  render(<SectionRenderer sections={[external.section]} slug="x" />);
  expect(screen.getByRole("link")).toHaveAttribute("target", "_blank");
  expect(document.querySelector("form, input")).toBeNull();
});
