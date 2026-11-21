# Mybusinessweb

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.0.3.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4210/`. The application will automatically reload whenever you modify any of the source files.

## Translations (English / Arabic)

The UI is bilingual with [Transloco](https://jsverse.gitbook.io/transloco). Users switch language from the dropdown in the navbar; the choice is saved in a `lang` cookie, and Arabic switches the whole layout to right-to-left.

- **Change a label:** edit `public/i18n/en.json` or `public/i18n/ar.json`. Both files have the same keys, grouped by page (`receiving.*`, `product.*`, …) plus shared ones (`common.*`, `lines.*`, `messages.*`). The files are static assets, so a label change needs no code change.
- **Use a key in a template:** the template is wrapped in `<ng-container *transloco="let t">`, then use `{{ t('common.save') }}`, `[placeholder]="t('lines.productSearchPlaceholder')"`, or with values `{{ t('category.updateTitle', { name: x }) }}` (`"Update: {{name}}"` in the JSON).
- **Use a key in code:** inject `TranslocoService` and call `this.transloco.translate('receiving.messages.posted')`.
- **Add a page:** add `TranslocoDirective` to the component's `imports`, add its keys to **both** JSON files, and use logical Tailwind classes (`ms-*`, `pe-*`, `start-*`, `text-start`, `border-s`) instead of left/right ones so the page mirrors in Arabic. Icons that point "forward/back" get the `flip-rtl` class.
- **Add a language:** add it to `APP_LANGUAGES` in `src/app/core/i18n/languageservice.ts` and create `public/i18n/<code>.json`.

A key missing from `ar.json` falls back to the English text.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
