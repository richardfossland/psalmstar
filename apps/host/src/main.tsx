import { render } from "preact";
import { App } from "./App";
import { installErrorForwarding } from "./hostLog";
import "@salmestar/glass/src/fonts.css";
import "@salmestar/glass/src/tokens.css";
import "./style.css";

installErrorForwarding();
render(<App />, document.getElementById("app")!);
