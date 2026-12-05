import { createApp } from "./src/app.js";
import { env } from "./src/config/env.js";

const app = createApp();

app.listen(env.PORT, () => {
  console.log(`OKVIR server radi na http://localhost:${env.PORT}`);
});
