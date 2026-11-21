// tailwind.config.ts
export default {
    content: [
        "./src/**/*.{html,ts}",
        "./node_modules/flowbite/**/*.js",
    ],
    theme: {
        extend: {
            colors: {
                brand: "#0078ff",
            },
        },
    },
    plugins: {
        flowbite: {},
    },
};
