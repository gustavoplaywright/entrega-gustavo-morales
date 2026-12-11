/// <reference types="cypress" />

declare global {
  namespace Cypress {
    interface Chainable {
      /** Limpia imágenes, detecciones, batches y colas del simulador, y restaura su configuración. */
      resetEnvironment(): Chainable<void>;
    }
  }
}

Cypress.Commands.add('resetEnvironment', () => {
  cy.request('POST', '/__test/reset').its('status').should('eq', 200);
});

// Agregá acá tus propios comandos, helpers y tipos.
export {};
