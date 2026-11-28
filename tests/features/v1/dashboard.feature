Feature: The dashboard
  The monitor list searched and filtered, the Quick Stats, and the important events.

  Background:
    Given I am signed in to the monitoring dashboard as "admin"

  Scenario: The monitor list searched, then shown whole again
    When I search the monitors for "Kuma"
    Then the monitor list should show "Kuma itself"
    And the monitor list should not show "Nowhere"
    When I search the monitors for ""
    Then the monitor list should show "Nowhere"

  Scenario: The monitor list filtered by a state, then the filter taken off
    When I filter the monitors by "Down"
    Then the monitor list should show "Nowhere"
    And the monitor list should not show "Kuma itself"
    When I filter the monitors by "Down"
    Then the monitor list should show "Kuma itself"

  Scenario: The Quick Stats and the important events
    When the "Checkout push" monitor gets a push up
    Then the dashboard should count 3 monitors up
    And the dashboard should count 1 monitor down
    And the dashboard should count 0 monitors under maintenance
    And the dashboard should count 0 monitors paused
    And the important events should show "Nowhere"
