Feature: Signing in to the monitoring dashboard
  The one account of the app, its admin, signs in through the login form and out through its menu; a wrong password
  is refused with the form's own message.

  Scenario: The admin signs in through the form, then out
    When I sign in to the monitoring dashboard as "admin"
    Then I should be signed in to the monitoring dashboard
    When I sign out of the monitoring dashboard
    Then I should be signed out of the monitoring dashboard

  Scenario: A wrong password is refused
    Given I go to "/dashboard"
    When I fill in "Username" with "admin"
    And I fill in "Password" with "not-the-password"
    And I press "Log in"
    Then the login form should say "Incorrect username or password."
    And I should be signed out of the monitoring dashboard

  Scenario: Signed in the fast way, with the token of the first sign-in
    Given I am signed in to the monitoring dashboard as "admin"
    Then I should be signed in to the monitoring dashboard
