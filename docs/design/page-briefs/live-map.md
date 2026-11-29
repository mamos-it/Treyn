# Live rail map: design brief

## References observed on Mobbin

- [Shopify Live View](https://mobbin.com/screens/dfca7e4b-461b-49bc-9377-92575543a585): map owns the main canvas; concise metrics float over it; low contrast geography lets live markers lead.
- [Klaviyo activity map](https://mobbin.com/screens/9e0750ed-89c5-4296-87cd-44844b5fa846): narrow persistent navigation and restrained land fill preserve space for the geographic view.
- [GetYourGuide itinerary](https://mobbin.com/screens/4c6089bb-c5ed-4e53-8b37-307c502463ea): the ordered stop list and route map reinforce each other.

## Product decisions

- Italy and adjacent land have distinct local polygon layers. Major cities appear at national zoom; 119 province capitals, including shared seats, appear when zoomed in. Coordinates come from an offline GeoNames extract, with the provincial classification checked against Italy's 2026 administrative arrangement.
- Clusters retain the national overview. At closer zoom, coloured locomotive plus two carriage icons replace dots; their nose follows the feed bearing.
- New feed positions animate over the update interval when successive observations are fresh and plausibly close. They remain explicitly estimated, and movement stops when the feed is old or inconsistent.
- Cards use a stronger hierarchy: train identity, destination, direction, delay, and source freshness are scannable without reading the full itinerary.
- Pale land, cool sea, and quiet rails leave the colour scale for punctuality and line notices.
