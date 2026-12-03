plugins {
    `kotlin-dsl`
}

gradlePlugin {
    plugins {
        create("pluginsForCoolKids") {
            id = "rust"
            implementationClass = "RustPlugin"
        }
    }
}

repositories {
    google()
    mavenCentral()
}

dependencies {
    compileOnly(gradleApi())
    implementation("com.android.tools.build:gradle:9.5.1")
    // Align with build.gradle.kts: without it, AGP pulls kotlin-gradle-plugin 2.2.10 (without JvmTarget.JVM_25)
    implementation("org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.21")
}

dependencyLocking {
    lockAllConfigurations()
}

