// La imagen hero viaja en base64 (el flujo de subida a GitHub es de texto)
// y se decodifica antes de compilar.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const origen = "public/hero-forja.webp.b64";
const destino = "public/hero-forja.webp";
if (existsSync(origen)) {
  writeFileSync(destino, Buffer.from(readFileSync(origen, "utf8").replace(/\s/g, ""), "base64"));
  console.log("hero-forja.webp decodificada");
}
