import "@psalmstar/glass/src/fonts.css";
import "@psalmstar/glass/src/tokens.css";
import "./style.css";
import { render } from "preact";
import { App } from "./App";
import { PhoneSession } from "./session";

render(<App s={new PhoneSession()} />, document.getElementById("app")!);
