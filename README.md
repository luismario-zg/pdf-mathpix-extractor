# PDF → MathPix Markdown

Extractor de texto y **ecuaciones matemáticas** de PDF a [MathPix Markdown](https://mathpix.com/docs/mathpix-markdown/overview), con **algoritmos seleccionables y aportables por la comunidad**. Exporta a **LaTeX** y **Google Docs**. Corre **100 % en el navegador** — sin servidores, sin IA, sin OCR: solo análisis geométrico y de fuentes.

> El foco es recuperar las ecuaciones con la mayor fidelidad posible. En el PDF de
> referencia (una revista de olimpiada matemática compuesta con LaTeX) el mejor
> algoritmo recupera **15/15 (100 %)** de las ecuaciones del set de prueba sin
> fallos, frente al **47 %** de la extracción lineal clásica (estilo `pdftotext`).

## Por qué no IA ni OCR (por ahora)

Un PDF de LaTeX ya contiene los glifos con su **posición exacta, tamaño y fuente real**
(`CMMI10` = itálica matemática, `CMSY10` = símbolos, `CMEX10` = operadores grandes…).
Toda la estructura 2-D de una ecuación —exponentes, subíndices, raíces— está implícita
en esa geometría. El reto no es *reconocer* glifos (OCR) sino *reconstruir la estructura*
que el extractor lineal aplana. Eso se resuelve con geometría, es determinista, reproducible
y auditable. La IA/OCR quedan como una colección futura de algoritmos enchufables.

## Demo rápida

```bash
pnpm install
pnpm dev          # abre http://localhost:5173
```

Arrastra un PDF, elige un algoritmo (viene preseleccionado el mejor del benchmark),
pulsa **Extraer** y exporta a `.md`, `.tex` o Google Docs.

## Los tres algoritmos incluidos

| Algoritmo | Estrategia | Fuerte en | Débil en |
|-----------|-----------|-----------|----------|
| **Linear** (`linear`) | Concatenación en orden de lectura (control, estilo `pdftotext`) | Prosa | Toda la matemática |
| **Geometric** (`geometric`) | Segmenta prosa/matemáticas y reconstruye super/subíndices y símbolos desde la geometría | Matemática en línea | Raíces, blackboard, fracciones |
| **Structural** (`structural`) ⭐ | Descenso recursivo consciente de fuentes: radicandos `\sqrt{}`, anidamiento de scripts, blackboard `\mathbb{}`, funciones, display `$$` | Raíces, exponentes, conjuntos | Fracciones apiladas (ver Limitaciones) |

⭐ = predeterminado, fijado automáticamente por el benchmark.

## Benchmark reproducible

```bash
pnpm eval            # corre los 3 algoritmos sobre cesar.pdf y muestra la matriz de aciertos
pnpm eval --write    # además fija el ganador como predeterminado y escribe src/benchmark.json
```

La métrica es la **tasa de extracción sin fallos**: porcentaje de ecuaciones del set de
referencia (`eval/ground-truth.json`, transcritas a mano desde la geometría cruda de glifos)
recuperadas exactamente, comparando tras canonicalizar (estilo de llaves, `\cdot` vs `·`,
`−` vs `-`, etc.).

```
ALGORITHM                 MATH (sin fallos)     PROSE
Structural (font-aware)   15/15  (100%)         3/3
Geometric (layout-aware)  14/15  (93%)          3/3
Linear (baseline)          7/15  (47%)          3/3
```

Además, los **116 fragmentos `$…$` que produce el estructural sobre las páginas de prueba
parsean en KaTeX sin un solo error**, lo que confirma que el LaTeX emitido es válido.

## Arquitectura

```
src/
  core/
    types.ts          Modelo normalizado (Token, Line, Page, ParsedDocument)
    parse.ts          PDF.js → modelo normalizado (fuentes reales, líneas por baseline,
                      reasignación de radicales altos). Único archivo que conoce PDF.js.
    parse.browser.ts  Entrada del navegador (worker de PDF.js)
    fonts.ts          Clasificación de fuentes CM/AMS + recomposición de acentos
    glyphmap.ts       Unicode → LaTeX (símbolos, griego, blackboard)
    reconstruct.ts    Primitivas: segmentación texto/math + pila de baselines (scripts)
    render.ts         MathPix Markdown → HTML (markdown-it + KaTeX) para la vista previa
    exporters/        latex.ts · gdocs.ts · util.ts
  algorithms/
    registry.ts       Lista de algoritmos + DEFAULT_ALGORITHM_ID (lo escribe el eval)
    linear.ts · geometric.ts · structural.ts
  main.ts             UI
eval/
  ground-truth.json   Ecuaciones de referencia (verificadas)
  run.ts · score.ts · parsePdf.ts
```

El flujo: **PDF.js** extrae glifos posicionados → `parse.ts` los normaliza (fuente real
vía `commonObjs`, coordenadas top-down, agrupación por línea) → cada **algoritmo** es una
función pura `ParsedDocument → MathPix Markdown` → **exportadores** a `.md` / `.tex` /
HTML para Google Docs.

## Exportar a Google Docs

Google Docs no tiene LaTeX nativo. El botón **Google Docs** genera un `.html` autocontenido
con la matemática ya compuesta por KaTeX. Dos flujos:

1. Ábrelo en el navegador y **copia/pega** en Google Docs, o
2. **Súbelo a Google Drive** → *Abrir con Google Docs*.

Para ecuaciones *editables* dentro de Docs, exporta a `.tex` y usa el complemento
*Auto-LaTeX Equations*.

## Limitaciones conocidas (y siguientes pasos)

- **Fracciones apiladas** (`\frac{}{}`): el numerador/denominador y la barra son una *regla
  dibujada*, no texto. Hoy se aproximan como scripts. La mejora correcta es extraer las
  reglas horizontales del *operator list* de PDF.js para reconstruir `\frac` y el vínculo
  exacto del radicando. Es el siguiente algoritmo natural de la colección.
- **Matrices, alineaciones `align`, llaves grandes (`cases`)**: no se agrupan aún.
- **PDFs escaneados / sin texto embebido**: fuera de alcance (requeriría OCR, una categoría
  futura de algoritmos).

## Aportar un algoritmo

Ver [CONTRIBUTING.md](CONTRIBUTING.md). En resumen: copia `src/algorithms/_template.ts`,
impleméntalo, regístralo y corre `pnpm eval`.

## Licencia

MIT — ver [LICENSE](LICENSE).
