// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "PageStitchCore",
    platforms: [
        .iOS(.v17),
        .macOS(.v14)
    ],
    products: [
        .library(name: "PageStitchCore", targets: ["PageStitchCore"])
    ],
    targets: [
        .target(
            name: "PageStitchCore",
            path: "PageStitch/Shared (Core)"
        ),
        .testTarget(
            name: "PageStitchCoreTests",
            dependencies: ["PageStitchCore"],
            path: "Tests/PageStitchCoreTests"
        )
    ]
)
