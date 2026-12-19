# WASLA | وصلة — Official Branding Guidelines

## 1. Purpose

This document defines the company identity, branding standards, asset usage, customer-facing attribution, and implementation requirements for WASLA products.

All developers and AI coding agents working on WASLA projects must follow these guidelines when implementing or modifying company branding.

This directory is the single source of truth for WASLA branding assets within the project.

## 2. Company Identity

- Arabic name: وصلة
- English name: WASLA
- English display name: WASLA
- Industry: Software Engineering and Technology
- Business model: Proprietary digital products and professional software development services.
- Brand personality: Modern, innovative, professional, reliable, ambitious, and accessible.
- Visual identity: Modern Arabic technology.
- Brand symbol: A creative fusion of the English letter W and the Arabic letter و.

### English Company Description

WASLA is an independent software engineering and technology company focused on developing innovative digital products and delivering modern software solutions.

WASLA connects ideas, people, businesses, and technology through meaningful digital experiences. The company develops its own ecosystem of applications and platforms while providing custom software development, web and mobile applications, and system integration services.

WASLA aims to deliver reliable, secure, accessible, scalable, and user-centered software solutions.

### Arabic Company Description

وصلة هي شركة تقنية وهندسة برمجيات مستقلة، تُعنى بتطوير المنتجات الرقمية المبتكرة وتقديم الحلول البرمجية الحديثة للأفراد والشركات.

تعمل وصلة على ربط الأفكار والأشخاص والأعمال بالتكنولوجيا من خلال بناء منظومة من التطبيقات والمنصات الرقمية، إلى جانب تقديم خدمات تطوير البرمجيات والمواقع الإلكترونية وتطبيقات الهواتف الذكية وتكامل الأنظمة.

تسعى وصلة إلى تقديم حلول رقمية موثوقة وآمنة وسهلة الاستخدام وقابلة للتوسع، ترتكز على احتياجات المستخدمين الحقيقية.

## 3. Mission and Vision

### Mission

Transform ideas into meaningful digital solutions.

تحويل الأفكار إلى حلول رقمية ذات قيمة.

### Vision

Build a trusted technology ecosystem that connects people, businesses, and opportunities through software.

بناء منظومة تقنية موثوقة تربط الأشخاص والأعمال والفرص من خلال البرمجيات.

### Brand Slogan

English: Connecting ideas through technology.

Arabic: نربط الأفكار بالتقنية.

## 4. Brand Architecture

WASLA operates as a parent technology brand.

Every WASLA-owned application is an independent product with its own name, logo, colors, design system, target audience, and user experience.

The relationship between WASLA and its products follows an endorsed brand architecture.

The product remains the primary brand. WASLA appears as the parent company responsible for its development and ownership.

WASLA branding must complement the product identity, not replace it.

Do not:

- Merge WASLA logos with product logos.
- Replace product launcher icons with WASLA symbols.
- Force WASLA colors into product interfaces.
- Rename products to include WASLA.
- Redesign existing product branding without explicit approval.
- Imply WASLA ownership of client-owned or third-party products.

## 5. Official Brand Assets

Location: `assets/images/branding/WASLA/` (this folder; the older path `assets/WASLA-branding/` never existed in this repository)

| Asset | Usage |
|---|---|
| `wasla-light.png` | Full bilingual logo for light backgrounds |
| `wasla-dark.png` | Full bilingual logo for dark backgrounds |
| `wasla-no-text.png` | Universal colored brand symbol for both themes |

The symbol-only asset uses the original cyan, blue, and violet gradient and is shared between light and dark themes.

### Asset Rules

- Use only the supplied official logo assets.
- Preserve original aspect ratios.
- Preserve transparency.
- Preserve original colors and proportions.
- Use contain-based image fitting.
- Never stretch, crop, rotate, or distort logos.
- Never add shadows, glows, borders, or background effects.
- Never generate replacement logos.
- Never recolor the official symbol.
- Do not recreate the logo using text, emojis, or generic icons.
- Do not convert PNG files into SVG by simply embedding raster images.

If an asset is missing or unsuitable, report the issue instead of creating an unauthorized replacement.

## 6. Visual Identity

WASLA uses a modern Arabic technology identity.

Its visual language is characterized by:

- Clean geometric forms.
- Cyan, blue, and violet gradients.
- Professional typography.
- Minimalist layouts.
- Clear visual hierarchy.
- Appropriate spacing.
- Accessible contrast.

### Proposed Brand Palette

- Midnight Navy: #0D1538
- Electric Cyan: #00B8F5
- Electric Blue: #2859F5
- Digital Violet: #7935F5
- Light Neutral: #F8FAFC

These color values are provisional. The supplied logo assets take precedence.

Do not override the product's existing theme or color palette with WASLA colors.

### Typography

Preferred WASLA typography:

- Arabic headings: Cairo SemiBold or Bold.
- Arabic body text: Noto Sans Arabic.
- English text: Noto Sans.

When integrating WASLA into an existing application, preserve the application's typography system unless explicitly instructed otherwise.

## 7. Customer-Facing Attribution

### WASLA-Owned Products

English: A product by WASLA

Arabic: أحد منتجات وصلة

This is the preferred attribution for products owned by WASLA.

### Development Attribution

English: Developed by WASLA

Arabic: تطوير وصلة

Use development attribution where appropriate, including authorized client projects.

### Company Information

English: About WASLA

Arabic: عن وصلة

### Copyright

English: © [current year] WASLA. All rights reserved.

Arabic: © [current year] وصلة. جميع الحقوق محفوظة.

Use copyright notices only where ownership is accurate. Generate the year dynamically where appropriate.

### Attribution Rules

- Attribution must be localized.
- Attribution must remain secondary to the product identity.
- Avoid duplicating the company name when it is already displayed in the logo.
- Do not use "Powered by WASLA" as the default ownership attribution.
- Do not claim ownership of third-party products.

## 8. Branding Integration Points

### 8.1 Application Launch Experience

Keep the product logo as the primary element.

Where supported by the platform, display a subtle WASLA attribution near the bottom of the launch experience.

Use the appropriate full WASLA logo based on the background.

Do not introduce artificial delays, additional splash screens, or unnecessary animations solely for branding.

Respect native platform splash screen limitations.

### 8.2 Settings Page

Include a subtle WASLA branding section at the bottom of the settings page.

The section should contain:

- Localized ownership or development attribution.
- Theme-appropriate WASLA logo.
- Optional navigation to the About WASLA section.

The section should not interfere with settings functionality.

### 8.3 About Application

Include the following where appropriate:

- Product name and logo.
- Current application version.
- WASLA ownership attribution.
- WASLA logo.
- Short company description.
- Copyright information.
- Navigation to About WASLA.
- Verified official company links, when available.

Retrieve the application version from existing application metadata rather than hardcoding it.

### 8.4 About WASLA

Provide a professional, localized company information screen or section.

Include:

- Full WASLA logo.
- Company name.
- Company description.
- Mission.
- Vision.
- Brand slogan.
- Official website and contact information, when available.

Keep the presentation consistent with the application's existing design system.

Do not add unverified claims, statistics, awards, partnerships, or company registration details.

### 8.5 Websites and Web Applications

Display subtle WASLA attribution in the website footer where appropriate.

Keep the product identity primary.

Do not add prominent WASLA branding to every page, navigation bar, or product header.

### 8.6 Application Store Listings

Use WASLA as the developer or publisher identity where permitted and supported by the verified developer account.

Include accurate WASLA attribution in product descriptions where appropriate.

Do not modify application store metadata or publisher identities without authorization.

### 8.7 Documentation

Identify WASLA as the owner or developer in relevant project documentation.

Use accurate ownership and development attribution.

### 8.8 Legal and Privacy Information

Use WASLA in legal documents only when legally accurate.

Do not assume that WASLA is the registered legal entity, data controller, or contractual party without verified information.

## 9. Light and Dark Theme Support

Automatically select the appropriate full logo according to the actual background on which it is displayed.

- Light background: `wasla-light.png`
- Dark background: `wasla-dark.png`
- Symbol-only presentation: `wasla-no-text.png`

The colored symbol remains unchanged between themes.

Do not use image inversion or automatic recoloring to create dark-mode logos.

Verify readability, contrast, and transparency in both themes.

## 10. Localization and Accessibility

Support the application's existing languages and localization architecture.

For Arabic and English applications:

- Support RTL and LTR layouts.
- Localize all attribution strings.
- Localize company descriptions.
- Use appropriate text alignment.
- Preserve logo orientation in RTL layouts.
- Never mirror the WASLA symbol.
- Provide accessible image labels.
- Ensure sufficient contrast.
- Support responsive layouts and accessibility text scaling.

The logo itself must not be translated, mirrored, or modified.

## 11. Technical Implementation

Before implementing WASLA branding, inspect the existing project architecture, assets, theme system, navigation, localization, and reusable components.

Create a centralized, reusable branding implementation using the project's existing framework and conventions.

Recommended logical components:

- WaslaBranding
- WaslaAttribution
- WaslaAbout
- WaslaCompanyInfo

Adapt component names to the project's naming conventions.

The reusable branding component should support:

- Automatic theme-aware logo selection.
- Full logo and symbol-only variants.
- Localized attribution.
- Responsive sizing.
- Horizontal and vertical layouts.
- Accessible semantic labels.
- Optional navigation to About WASLA.
- Configurable visibility.

Centralize company information, asset references, translations, and approved external links.

Avoid:

- Duplicated branding implementations.
- Hardcoded translations.
- Unnecessary dependencies.
- Unnecessary network requests.
- Artificial startup delays.
- Changes to unrelated functionality.
- Excessive branding throughout the application.

All required logo assets must be bundled locally and remain available offline.

## 12. Engineering Principles

WASLA products should prioritize:

- Clean and maintainable architecture.
- Modular and reusable components.
- Security and privacy by design.
- Performance and efficiency.
- Accessibility.
- Scalability.
- Localization.
- Responsive interfaces.
- Consistent error handling.
- Testing and documentation.
- Long-term maintainability.

Branding changes must not compromise existing application functionality or performance.

## 13. Official Company Information

- Company name: WASLA | وصلة
- Website: Not provided.
- Support email: Not provided.
- Business email: Not provided.
- Social media accounts: Not provided.
- Legal registration details: Not provided.

Never invent missing company information.

Do not display empty links, placeholder contact details, or unavailable social media buttons to customers.

Update this section only when official information is provided.

## 14. Instructions for AI Coding Agents

When implementing WASLA branding:

1. Read this document completely.
2. Inspect the supplied logo assets.
3. Inspect the existing project architecture.
4. Identify suitable customer-facing branding locations.
5. Determine whether the project is WASLA-owned or client-owned.
6. Follow the existing product design system.
7. Create a reusable branding implementation.
8. Integrate WASLA into appropriate supported screens.
9. Verify theme switching and localization.
10. Verify logo transparency, sizing, and contrast.
11. Run relevant tests and validation checks.
12. Report modified files, implementation decisions, and outstanding issues.

Do not redesign unrelated screens or modify official branding assets without explicit approval.

If these guidelines conflict with platform limitations or project requirements, report the conflict and propose a suitable solution.

## 15. Acceptance Criteria

A WASLA branding implementation is complete when:

- Customers can recognize WASLA as the company behind the product.
- The product retains its independent visual identity.
- Official WASLA assets are used correctly.
- Branding is consistent across appropriate screens.
- Light and dark themes are supported.
- Arabic and English layouts work correctly where supported.
- Logos are not distorted, cropped, or mirrored.
- No unverified company information is displayed.
- Existing functionality is preserved.
- No unnecessary startup delays or performance overhead are introduced.
- Branding is centralized and reusable.

## 16. Core Brand Principle

Every product has its own identity. Every WASLA-owned product shares the same origin.

لكل منتج هويته، ووصلة تجمعها.