import XCTest

final class AppLessUITests: XCTestCase {
    func testCounterStateSurvivesHomeAndReopen() {
        let app = XCUIApplication()
        app.launch()
        capture(app, name: "Home")
        app.buttons["Try an offline counter"].tap()
        app.buttons["Add one"].tap()
        XCTAssertTrue(app.staticTexts["Count: 1"].exists)
        app.buttons["Return to home"].tap()
        app.buttons["Offline counter"].tap()
        XCTAssertTrue(app.staticTexts["Count: 1"].exists)
    }

    func testConversionFromGateway() throws {
        guard let endpoint = ProcessInfo.processInfo.environment["APPLESS_TEST_GATEWAY"] else {
            throw XCTSkip("Start the local model fixture to enable this integration test.")
        }
        let app = XCUIApplication()
        app.launchArguments = ["-gatewayAddress", endpoint]
        app.launch()
        app.buttons["Kitchen converter"].tap()
        XCTAssertTrue(app.staticTexts["12.35 ounces"].waitForExistence(timeout: 20))
        capture(app, name: "Conversion")
        app.buttons["Show original"].tap()
        XCTAssertTrue(app.staticTexts["350 grams"].waitForExistence(timeout: 20))
    }
    private func capture(_ app: XCUIApplication, name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
