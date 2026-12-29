import "./style.css";
export const metadata = {
  title: "ReMarket · Second-hand marketplace",
  description: "Find pre-loved goods or sell locally.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
