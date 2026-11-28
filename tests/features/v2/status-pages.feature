Feature: Status pages and maintenance
  The site's status page read signed out: its overall state and its monitors with their uptime. A manual maintenance
  started and ended: its row, its banner on the status page, and the monitor it covers at its next check.

  Scenario: The status page, signed out
    When I open the "shop" status page
    Then the status page should say "Partially Degraded Service"
    And the status page should list the "Kuma itself" monitor with the uptime "100%"
    And the status page should list the "Nowhere" monitor with the uptime "0%"
    And the status page should not list the "Payments API" monitor

  Scenario: A maintenance started, then ended
    Given I am signed in to the monitoring dashboard as "admin"
    Then the "Database upgrade" maintenance should be inactive
    When I start the "Database upgrade" maintenance
    Then the "Database upgrade" maintenance should be active
    And the "Payments API" monitor should be under maintenance
    When I open the "shop" status page
    Then the status page should show the maintenance "Database upgrade"
    Given I am signed in to the monitoring dashboard as "admin"
    When I end the "Database upgrade" maintenance
    Then the "Database upgrade" maintenance should be inactive
    And the "Payments API" monitor should be up
