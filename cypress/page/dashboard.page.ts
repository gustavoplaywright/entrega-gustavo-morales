export type DashboardStatusFilter =
  | ''
  | 'QUEUED'
  | 'PROCESSED'
  | 'ERROR'
  | 'FAILED'
  | 'DUPLICATE'
  | 'UNASSOCIATED';

class DashboardPage {
  visit() {
    return cy.visit('/');
  }

  imagesHeading() {
    return cy.contains('h2', 'Imágenes');
  }

  statusFilter() {
    return cy.get('[data-cy="filter-status"]');
  }

  filterByStatus(status: DashboardStatusFilter) {
    return this.statusFilter().select(status);
  }

  visibleImageRows() {
    return cy.get('[data-cy="images-table"] tbody [data-cy="image-row"]');
  }

  imageRow(imageId: string) {
    return cy.get(`[data-cy="image-row"][data-image-id="${imageId}"]`);
  }

  imageDetectionsCount(imageId: string) {
    return this.imageRow(imageId).find('[data-cy="cell-detections"]');
  }

  imageStatusBadge(imageId: string) {
    return this.imageRow(imageId).find('[data-cy="status-badge"]');
  }

  openImageDetails(imageId: string) {
    return this.imageRow(imageId).click();
  }

  imageDetails() {
    return cy.get('[data-cy="image-detail"]');
  }

  statusTimeline() {
    return cy.get('[data-cy="timeline-item"]');
  }

  detectionSummary() {
    return cy.get('[data-cy="detail-detections"]');
  }

  boundingBox() {
    return cy.get('[data-cy="bbox"]');
  }
}

export const dashboardPage = new DashboardPage();
