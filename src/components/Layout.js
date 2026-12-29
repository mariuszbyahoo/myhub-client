import React, { Component } from "react";
import { useLocation } from "react-router-dom";
import { ConsentProvider } from "./ConsentContext/ConsentContext";
import MyHubShell from "./MyHub/MyHubShell";
import { hasAccountChrome } from "../account";

/**
 * The /account/* and /error screens bring their own minimal chrome (logo + language switch, design
 * §2.6), so they render WITHOUT the full nav shell. Everything else keeps MyHubShell.
 */
export const ShellSwitch = ({ children }) => {
  const { pathname } = useLocation();
  if (hasAccountChrome(pathname)) return <>{children}</>;
  return <MyHubShell>{children}</MyHubShell>;
};

export class Layout extends Component {
  static displayName = Layout.name;

  render() {
    // MyHub is the sole brand: always render the sidebar shell.
    return (
      <ConsentProvider>
        <ShellSwitch>{this.props.children}</ShellSwitch>
      </ConsentProvider>
    );
  }
}
