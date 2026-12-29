import { fireEvent, render, screen } from "@testing-library/react";
import i18n from "../i18n";
import ConfirmationDialog from "./ConfirmationDialog";

const button = (key) => screen.queryByRole("button", { name: i18n.t(key) });

const renderDialog = (props) => {
  const onConfirm = jest.fn();
  const onCancel = jest.fn();
  render(
    <ConfirmationDialog
      open
      title="Title"
      message="Message"
      hasCancelOption
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...props}
    />
  );
  return { onConfirm, onCancel };
};

describe("ConfirmationDialog", () => {
  test("positive: shows its texts, and each button runs only its own handler", () => {
    const { onConfirm, onCancel } = renderDialog({ confirmBtnMsg: "WithdrawContract", cancelBtnMsg: "CloseWindow" });

    expect(screen.getByText("Title")).toBeInTheDocument();
    expect(screen.getByText("Message")).toBeInTheDocument();
    fireEvent.click(button("WithdrawContract"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(button("CloseWindow"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  test("negative: confirmDisabled blocks confirm and leaves cancel usable", () => {
    const { onConfirm, onCancel } = renderDialog({ confirmDisabled: true });

    expect(button("Confirm")).toBeDisabled();
    fireEvent.click(button("Confirm"));
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(button("Cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test("edge: without confirmDisabled and button texts, confirm is enabled and the default labels show", () => {
    renderDialog();

    expect(button("Confirm")).toBeEnabled();
    expect(button("Cancel")).toBeInTheDocument();
  });

  test("edge: without the cancel option only confirm is offered", () => {
    renderDialog({ hasCancelOption: false });

    expect(button("Cancel")).toBeNull();
    expect(button("Confirm")).toBeInTheDocument();
  });

  test("edge: a closed dialog renders nothing", () => {
    renderDialog({ open: false });

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
