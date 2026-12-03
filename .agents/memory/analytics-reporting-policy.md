---
name: Analytics reporting policy
description: Why complaint analytics retains archived-pole history and uses UTC submission-date windows
---

Complaint analytics includes complaints attached to archived poles, while map/inventory pole counts exclude archived poles. Complaint metrics use submission dates and current complaint status.

**Why:** Archiving an asset must not silently erase historical complaint volume, and analytics drilldowns must agree with the existing complaint listing.

**How to apply:** Keep the same complaint scope across cards, ward comparisons, distributions, insights and complaint drilldowns. Do not use date-filtered complaint joins to count inventory poles.

Use UTC inclusive calendar dates translated to half-open timestamp boundaries for analytics and complaint-list drilldowns. Resolution percentage is current Resolved divided by submissions in that window, not historical status or time to resolve.

**Why:** UTC matches the existing complaint listing's date contract; choosing a different timezone for analytics would make the same displayed dates yield different drilldown totals.

**How to apply:** Label UTC explicitly, pass resolved start/end calendar dates into drilldowns, and require a coordinated contract change if the product later adopts a local reporting timezone.
