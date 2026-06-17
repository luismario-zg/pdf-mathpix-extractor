# Aportar un algoritmo de extracción

El objetivo del proyecto es ser una **colección abierta de algoritmos** que conviertan un
PDF (ya parseado a un modelo geométrico) en MathPix Markdown. Añadir el tuyo son ~3 pasos.

## 1. El contrato

Tu algoritmo es una función pura sobre `ParsedDocument`. Nunca tocas PDF.js, la UI ni los
exportadores.

```ts
interface ExtractionAlgorithm {
  id: string;          // kebab-case único
  name: string;        // nombre visible en la UI
  description: string; // estrategia y trade-offs (1 línea)
  author?: string;
  extract(doc: ParsedDocument, options?: AlgorithmOptions): ExtractionResult;
}
```

El modelo que recibes (ver [`src/core/types.ts`](src/core/types.ts)):

```ts
ParsedDocument → pages[] → { tokens[], lines[] }
Token = {
  text: string;       // Unicode ya decodificado por PDF.js
  x, top: number;     // posición top-down (top menor = más arriba)
  width, height: number;
  fontSize: number;
  font: string;       // nombre real: "CMMI10", "CMSY10", "CMEX10", …
  fontClass: FontClass;  // "mathItalic" | "mathSymbol" | "mathExt" | "amsSymbol" | "roman" | "text" | …
  isSpace: boolean;
}
Line = { baseline, fontSize, x, tokens[] }   // tokens ordenados por x
```

Claves para reconstruir matemáticas:

- **Super/subíndice**: el token está desplazado en `top` respecto al baseline de la línea
  **y** tiene `fontSize` menor. Usa la pila de baselines de
  [`reconstruct.ts`](src/core/reconstruct.ts) (`reconstructScripts`) o escribe la tuya.
- **Tipo de símbolo**: úsalo desde `fontClass`/`font`. `mathItalic` = variable, `mathSymbol`
  = operador/relación, `mathExt` = raíz/operador grande, `amsSymbol` = AMS/blackboard.
- **Texto vs matemáticas en una línea**: `segmentLine(tokens)` divide en segmentos
  `text`/`math`.
- **Unicode → LaTeX**: `glyphToLatex(text)` traduce símbolos y griego.

## 2. Implementar

Copia la plantilla y edítala:

```bash
cp src/algorithms/_template.ts src/algorithms/mi-algoritmo.ts
```

## 3. Registrar y medir

En [`src/algorithms/registry.ts`](src/algorithms/registry.ts) agrégalo a `ALGORITHMS`:

```ts
import { miAlgoritmo } from "./mi-algoritmo";
export const ALGORITHMS = [linearAlgorithm, geometricAlgorithm, structuralAlgorithm, miAlgoritmo];
```

Mide su tasa de extracción sin fallos:

```bash
pnpm eval            # matriz de aciertos por ecuación + resumen
pnpm eval --write    # si gana, queda como predeterminado y actualiza el benchmark de la UI
```

`DEFAULT_ALGORITHM_ID` y `src/benchmark.json` los genera el eval — **no los edites a mano**.

## Ampliar el set de referencia

Si tu PDF expone construcciones nuevas (fracciones, matrices, integrales con límites…),
añade casos a [`eval/ground-truth.json`](eval/ground-truth.json). Transcribe la ecuación
**desde la geometría cruda** (no desde la salida de un algoritmo, para no sesgar). Cada
caso lista en `accept` formas LaTeX equivalentes; basta que una aparezca (tras
canonicalizar) para contar como acierto. Puedes apuntar el eval a otro PDF con
`pnpm eval --pdf otro.pdf`.

## Calidad

```bash
pnpm tsgo     # type-check (debe pasar)
pnpm build    # build de producción (debe pasar)
```

Mantén el algoritmo **determinista** (mismo PDF → misma salida) y **puro** (sin estado
global). Comenta el *porqué* de las heurísticas, no el *qué*.
