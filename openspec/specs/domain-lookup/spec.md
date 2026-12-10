# domain-lookup Specification

## Purpose

Lets an agent in any repo find out what a domain term means and catch avoided words, using the same domain version its repo is built against.

## Requirements

### Requirement: Use the installed domain version
Lookups SHALL use the domain packages that the current repo depends on directly, at their installed versions, and every answer SHALL name the domain and version it came from.

#### Scenario: Installed version is older than the latest
- **WHEN** a repo has version 0.1.0 installed and a later version exists
- **THEN** answers come from 0.1.0 and say so

#### Scenario: Several domains
- **WHEN** a repo depends on two domain packages that define the same term
- **THEN** the answer gives both definitions, each with its domain

#### Scenario: Not a dependency
- **WHEN** a domain package is present but the repo does not depend on it directly
- **THEN** it does not appear in any answer

### Requirement: Read the domain repo itself
When the current repo is itself a domain package, lookups SHALL use its working files.

#### Scenario: Unpublished term
- **WHEN** a term is added to a glossary in the domain repo and not yet published
- **THEN** a later lookup in that repo finds it

### Requirement: Look up a term
Looking up a term SHALL return its definition, its avoided words and the bounded context that owns it, ignoring letter case.

#### Scenario: Defined term
- **WHEN** an agent in a repo that depends on go-game looks up "komi"
- **THEN** it receives the definition of Komi, its avoided words and the Gameplay context

#### Scenario: Avoided word
- **WHEN** an agent looks up "invitation"
- **THEN** it learns that the term to use is Invite, with Invite's definition

#### Scenario: Unknown term
- **WHEN** an agent looks up a word no glossary mentions
- **THEN** the answer says it is undefined, lists the defined terms, and says to propose a new term to the domain repo rather than invent one

### Requirement: Check wording
Checking a text SHALL report each avoided word it contains, with the term to use instead and the context that owns it.

#### Scenario: Avoided word in a sentence
- **WHEN** an agent checks "Send an invitation to the user"
- **THEN** the report names "invitation" with Invite, and "user" with Player

#### Scenario: Avoided word inside a name
- **WHEN** an agent checks the name "sendInvitation"
- **THEN** the report names "invitation" with Invite

#### Scenario: Part of a longer word
- **WHEN** an agent checks "display"
- **THEN** "play" is not reported

#### Scenario: Part of a defined term
- **WHEN** an avoided word appears only as part of a defined term
- **THEN** it is not reported

#### Scenario: Nothing to report
- **WHEN** a text contains no avoided words
- **THEN** the report says so

### Requirement: Treat reports as advice
A wording report SHALL describe its findings as candidates to judge in context and SHALL include any qualification the glossary gives for an avoided word.

#### Scenario: Everyday word
- **WHEN** an agent checks "the next action in the build"
- **THEN** "action" is reported as a candidate that may be fine if it does not refer to a Move

#### Scenario: Qualified word
- **WHEN** a text uses "handicap"
- **THEN** the report includes the glossary's note that a handicap is a different thing from Komi

### Requirement: Explain a missing domain
When there is nothing to read, a lookup SHALL explain why and how to fix it, and the session SHALL otherwise work normally.

#### Scenario: No domain package
- **WHEN** the repo depends on no domain package
- **THEN** the answer says so

#### Scenario: Dependency not installed
- **WHEN** the repo depends on packages that are not installed
- **THEN** the answer names them as missing and says to install dependencies

#### Scenario: Unsupported layout
- **WHEN** an installed domain package declares an unsupported layout version
- **THEN** the answer names the package and the supported versions

### Requirement: Never change anything
Lookups SHALL NOT change files or contact the network.

#### Scenario: Lookup leaves the repo unchanged
- **WHEN** any lookup runs
- **THEN** the repo's files are the same as before
