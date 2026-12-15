# Akeenah Flow interface

## Context

A finance employee reviews supplier obligations on a laptop in a brightly lit
Nairobi office, often comparing the screen with bank statements. A light surface,
strong text contrast and compact tables support that task.

## Strategy

Restrained. White content, neutral background, muted teal for selection and primary
actions. The seed hue is 200 degrees; state colors have named roles.

## Tokens

Use OKLCH tokens in src/styles.css. Primary: oklch(0.43 0.075 200), ink:
oklch(0.25 0.015 200), muted: oklch(0.46 0.015 200), canvas: oklch(0.975 0 0).
Amber indicates attention; red indicates failure; green indicates availability.
Status text accompanies every color.

## Typography and layout

System sans; tabular numerals for money; 14px body, 13px labels, 28px page titles.
240px sidebar, restrained page widths, thin table rules, 10px panel corners.
Forms are pages, not modal dialogs. On small screens navigation wraps and tables
scroll within labelled regions; forms become single column.

## Interaction

Native fields, explicit labels, visible focus, persistent error messages, disabled
save buttons during requests, status feedback. Motion is limited to 160ms state
transitions, disabled for reduced-motion users.
