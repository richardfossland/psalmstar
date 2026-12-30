import "@psalmstar/glass/src/fonts.css";
import "@psalmstar/glass/src/tokens.css";
import "./style.css";
import { render } from "preact";
import { App, Crashed } from "./App";
import { PhoneSession } from "./session";

render(
  <Crashed>
    <App s={new PhoneSession()} />
  </Crashed>,
  document.getElementById("app")!,
);
