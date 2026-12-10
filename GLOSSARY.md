# Org Engineering

How the org builds software with people and agents, shared by every product and domain.

## Delivery

**Walking Skeleton**:
The thinnest version of a system that runs end to end through every major component, deployed through its real pipeline, before features are added.
_Avoid_: Spike, prototype, MVP

**Integration Point**:
A place where two separately built parts must work together at runtime, such as a contract published by one repo and used by another. A Walking Skeleton exists to prove every Integration Point.
_Avoid_: Seam (keep for a place where behavior can be changed without editing the code there), join, joint
