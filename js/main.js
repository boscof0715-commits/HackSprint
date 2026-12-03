// sameway entry: view modules register themselves into core on import, then the app starts.
import { start } from "./core.js";
import "./board.js";
import "./verify.js";
import "./trip.js";

start();
