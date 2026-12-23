export default function Footer() {
  // computed on every request, so it always shows the current year
  const year = new Date().getFullYear();
  return (
    <footer className="footer">
      <p className="muted">
        © {year}{" "}
        <a href="https://akashbachhar.com" target="_blank" rel="noopener noreferrer" className="footer-link">
          akashbachhar.com
        </a>{" "}
        · All rights reserved.
      </p>
    </footer>
  );
}
