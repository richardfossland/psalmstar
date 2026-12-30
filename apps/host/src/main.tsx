import { render } from "preact";
import { App } from "./App";
import { installErrorForwarding } from "./hostLog";
import "@psalmstar/glass/src/fonts.css";
import "@psalmstar/glass/src/tokens.css";
import "./style.css";

installErrorForwarding();
render(<App />, document.getElementById("app")!);
