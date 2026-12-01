# Tokyo Material

> Not reviewed: an agent drafted this guidance, and no person has checked it yet.

## Character

Wils's default UI kit: Material 3 on the Tokyo Mono palette, Tokyo Night accents on Windows 11 Fluent 2 greys. Every Material component is here; a difference from Material 3 is a named exception that says why.

The look is calm and dark by default, with a light Day mode that keeps the same greys and accents. Colour is rare, so when it shows up it means something.

## Colour use

Keep it neutral; colour means state. Text and marks on a container use its on-container colour.

Use the primary blue for the one action a screen wants, for links and for the focus ring. Secondary teal and tertiary purple mark selection and a second accent. They are not statuses. Red is for errors and destructive actions only. Yellow means warning or pending, orange means caution, cyan means information, and green means success.

Never carry meaning in colour alone. Pair it with a label or an icon.

## Type

Set names and labels in the brand face, and code and numbers in the mono face with tabular figures.

Use Material's type scale. Pick the style by the job of the text, not by the size you want. Display and headline set titles, title sets a card or dialog heading, body sets reading text and label sets controls. Keep body lines under about 75 characters.

## Layout

Group related things, and leave more space between groups than inside them. Material's spacing steps and window size classes set the rest.

On a phone, use one column and a single scroll. On a desktop, use a navigation rail or side panel. Stop the content column at a readable width.

## Shape

Use Material's corner scale. Controls such as buttons and chips take the small and full corners, and cards, sheets and dialogs take the medium and large ones. A shape does not change by state; a state changes colour, a state layer or elevation.

## Components

Pick each control from the kit's components and use its own markup, states and behaviour. Use the filled button for the main action, tonal or outlined for the next one, and text for the least. Use a dialog only when the person must decide before going on.

When no component fits, say what is missing instead of drawing one.

A screen follows the kit's rules and adds none of its own.

## Motion

Move only with Material's motion tokens; under reduced motion, nothing moves.

Move to show where something came from or went, never to decorate.

## Writing

Name the thing, not its condition. Write in sentence case, and say a fact once.

Write a label as the action it does: "Save", not "Click here to save". Write an error as what happened and what to do next.

## Do and Don't

- Do use token names for every colour, size, shape, type and motion value.
- Do keep Tokyo's greys for surfaces and use the accents for meaning.
- Don't use red for anything but an error or a destructive action.
- Don't use body text in the comment colour; it is for code comments and placeholders.
- Don't add a colour, corner or motion the kit does not have.
