/**
 * Ejemplo provisto: smoke test del entorno y uso de fixtures.
 * Sirve de referencia de convenciones. Podés modificarlo, moverlo o borrarlo.
 */
describe('Smoke - el entorno está arriba', () => {
  beforeEach(() => cy.resetEnvironment());

  it('responde /health y el dashboard carga', () => {
    cy.request('/health').its('body.status').should('eq', 'ok');
    cy.visit('/');
    cy.contains('Servicio de derrames en suelo').should('be.visible');
  });

  it('acepta un evento de subida de los fixtures', () => {
    cy.fixture('s3-events/01-pad_spill_001.json').then((event) => {
      cy.request('POST', '/api/lambda/events', event).then((res) => {
        expect(res.status).to.eq(202);
        expect(res.body.imageId).to.be.a('string');
      });
    });
  });
});
