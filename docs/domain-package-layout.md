# Domain Package Layout, Version 1

Every domain repo publishes one package with this layout. The org owns the layout; each domain owns the content. The `validate-domain` action enforces it.

| Path | Required | Content |
|---|---|---|
| `domain.json` | Yes | The manifest, described below |
| `GLOSSARY-MAP.md` | Yes | Links to each context's glossary |
| `contexts/<context>/GLOSSARY.md` | Yes | The context's terms, described below |
| `contexts/<context>/model.ttl` | No | The context's module of the formal model, in Turtle |
| `contexts/<context>/shapes.ttl` | No | SHACL rules the context's fixtures must follow |
| `contexts/<context>/mappings/<name>.ts` | No | Code that states a record of the schema `<name>`, from the context's contracts, in the context's module of the formal model. It is written in TypeScript and published compiled, as `<name>.js` and `<name>.d.ts` beside it. |
| `core-model.ttl` | No | The shared core of the formal model, aligning each module's terms to the upper ontology |
| `governance-shapes.ttl` | No | SHACL rules every module of the formal model must follow |
| `vendor/<ontology>/<version>/` | No | A pinned copy of an external ontology the model imports, with its license |
| `contracts/<context>/openapi.yaml` | No | Requests the context's service answers, in OpenAPI 3.1 |
| `contracts/<context>/asyncapi.yaml` | No | Events the context's service sends or receives, in AsyncAPI 3.0 |
| `contracts/<context>/schemas/<name>.schema.json` | No | JSON Schema 2020-12 shared by contracts and fixtures. Names are unique across contexts. |
| `fixtures/<name>/*.json` | No | Example records, each valid against the schema named `<name>` |
| `docs/adr/NNNN-title.md` | No | Decisions, with unique numbers |

Every directory under `contexts/` and `contracts/` is a context the manifest declares.

## Formal model

The formal model is the machine-readable counterpart of the glossaries, written in Turtle with OWL, SKOS and SHACL. Each term is defined once, in its owning context's module, and other modules reuse it by its IRI. The core holds only the alignments to the upper ontology, which is vendored at a pinned version so checks run offline and an upgrade is a reviewed change.

## Manifest

```json
{
  "name": "go-game",
  "layoutVersion": 1,
  "contexts": [{ "name": "gameplay", "subdomain": "core" }]
}
```

`subdomain` is `core`, `supporting` or `generic`. List only contexts the domain defines itself; a bought-in service has no glossary and is not listed.

## Glossary entries

```markdown
**Term**:
Its natural-language definition.
_Avoid_: Words not to use for it, separated by commas
```

## Using the checks

```yaml
- uses: pstephenwille/go-game-org-ai/actions/validate-domain@v0.14.0
- uses: pstephenwille/go-game-org-ai/actions/check-breaking-changes@v0.14.0
  with:
    token: ${{ secrets.GITHUB_TOKEN }}
- uses: pstephenwille/go-game-org-ai/actions/check-glossary-changes@v0.14.0
  with:
    token: ${{ secrets.GITHUB_TOKEN }}
```

`check-breaking-changes` compares contracts with the latest published version. A breaking change must raise the minor version before 1.0.0, and the major version after.

It also compares the terms that each `contexts/<context>/model.ttl` defines under its own ontology's IRI. A published term can be removed only if the published version had already marked it `owl:deprecated true`, and removing it is a breaking change. A renamed term counts as removed. It doesn't notice a term whose meaning changed, such as a stricter SHACL rule.

`check-glossary-changes` compares the glossaries with the latest published version. For each changed or removed term it lists the definitions that use the term's name or plural, so the reviewer knows which to reread. That list is advice. The check fails only when a glossary changed and the package's version is not newer than the published one, because the change would never be published.

## Changing the layout

A change that invalidates an existing package needs a new layout version. Keep supporting the old one until every domain repo has moved.
