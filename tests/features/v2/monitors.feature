Feature: Monitors
  The monitors of the site, read from their badge, their uptime and their heartbeats; a push monitor set by its pushes;
  a monitor of the scenario's own added, paused, resumed and deleted through the app's form and its Confirm modal.

  Background:
    Given I am signed in to the monitoring dashboard as "admin"

  Scenario: A monitor that answers is up, one on a closed port is down
    Then the "Kuma itself" monitor should be up
    And the "Kuma itself" monitor should have at least 1 heartbeat
    And the 24-hour uptime of the "Kuma itself" monitor should be "100%"
    And the "Nowhere" monitor should be down
    And the 24-hour uptime of the "Nowhere" monitor should be "0%"

  Scenario: A push monitor is up after a push up, down after a push down
    When the "Checkout push" monitor gets a push up
    Then the "Checkout push" monitor should be up
    When the "Checkout push" monitor gets a push down with the message "Queue full"
    Then the "Checkout push" monitor should be down
    And I should see the toast "[Checkout push] [DOWN] Queue full"
    When I close the toast "[Checkout push] [DOWN] Queue full"

  # Uptime Kuma 2.5 logs "this.$t is not a function" after a monitor is saved: the app's own console error, warned about
  # here, not failed on.
  @js-warn
  Scenario: A push monitor of the scenario's own: added, paused, resumed, deleted
    When I add a push monitor named "Nightly backup"
    Then I should see the toast "Added Successfully."
    And the monitor list should show "Nightly backup"
    When I pause the "Nightly backup" monitor
    Then the "Nightly backup" monitor should be paused
    And I should see the toast "Paused Successfully."
    When I resume the "Nightly backup" monitor
    Then the "Nightly backup" monitor should not be paused
    When I delete the "Nightly backup" monitor
    Then the monitor list should not show "Nightly backup"
    And I should see the toast "Deleted Successfully."

  @js-warn
  Scenario: An HTTP monitor of the scenario's own is up at its first check
    When I add an HTTP monitor named "Home page" for "http://localhost:3001"
    Then the "Home page" monitor should be up
    When I delete the "Home page" monitor
    Then the monitor list should not show "Home page"
