# Each scenario fails at its last step by design. They change nothing on the site: they sign in, open pages and read.
@must-fail
Feature: The site, asserted wrong
  Each scenario asserts something about the site that is not true, at its last step.

  Scenario: A monitor that is up, asserted down
    Fails with: Expected the "Kuma itself" monitor to be down, but its badge says "Up"
    Given I am signed in to the monitoring dashboard as "admin"
    Then the "Kuma itself" monitor should be down

  Scenario: A monitor the list does not have
    Fails with: Expected a monitor "Nobody's monitor" in the monitor list, but it has none.
    Given I am signed in to the monitoring dashboard as "admin"
    Then the "Nobody's monitor" monitor should be up

  Scenario: A monitor that runs, asserted paused
    Fails with: Expected the "Kuma itself" monitor to be paused, but it is not.
    Given I am signed in to the monitoring dashboard as "admin"
    Then the "Kuma itself" monitor should be paused

  Scenario: An uptime the monitor does not have
    Fails with: Expected the 24-hour uptime of the "Kuma itself" monitor to be "50%", but it is "100%".
    Given I am signed in to the monitoring dashboard as "admin"
    Then the 24-hour uptime of the "Kuma itself" monitor should be "50%"

  Scenario: A monitor the list does not show
    Fails with: Expected the monitor list to show "Nobody's monitor", but it does not.
    Given I am signed in to the monitoring dashboard as "admin"
    Then the monitor list should show "Nobody's monitor"

  Scenario: A count the Quick Stats do not show
    Fails with: Expected the dashboard to count 9 monitors paused, but it counts 0.
    Given I am signed in to the monitoring dashboard as "admin"
    Then the dashboard should count 9 monitors paused

  Scenario: A toast that never came
    Fails with: Expected a toast "Never said", but the page shows none.
    Given I am signed in to the monitoring dashboard as "admin"
    Then I should see the toast "Never said"

  Scenario: A push to a monitor that takes none
    Fails with: The "Kuma itself" monitor has no push URL: it is not a push monitor.
    Given I am signed in to the monitoring dashboard as "admin"
    When the "Kuma itself" monitor gets a push up

  Scenario: A status page that says something else
    Fails with: Expected the status page to say "All Systems Operational", but it says "Partially Degraded Service".
    When I open the "shop" status page
    Then the status page should say "All Systems Operational"

  Scenario: A monitor the status page does not list
    Fails with: Expected the status page to list the "Payments API" monitor, but it does not.
    When I open the "shop" status page
    Then the status page should list the "Payments API" monitor

  Scenario: A maintenance that is not active
    Fails with: Expected the "Database upgrade" maintenance to be active, but its row says "Inactive".
    Given I am signed in to the monitoring dashboard as "admin"
    Then the "Database upgrade" maintenance should be active

  Scenario: A sign-in message the form does not give
    Fails with: Expected the login form to say "Welcome back", but it says "Incorrect username or password."
    Given I go to "/dashboard"
    When I fill in "Username" with "admin"
    And I fill in "Password" with "not-the-password"
    And I press "Log in"
    Then the login form should say "Welcome back"

  Scenario: Signed out, asserted signed in
    Fails with: Expected to be signed in to the monitoring dashboard, but the page shows the login form.
    Given I go to "/dashboard"
    Then I should be signed in to the monitoring dashboard
