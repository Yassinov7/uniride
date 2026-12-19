/** @type {import('next').NextConfig} */
const nextConfig = { distDir: process.env.UNIRIDE_BUILD_DIR || '.next' };

export default nextConfig;
