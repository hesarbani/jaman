using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class FooterContent : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ContentVersions",
                table: "ContentVersions");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ContentVersions",
                table: "ContentVersions",
                sql: "[Revision]>0 AND [Position] BETWEEN 0 AND 999 AND [Kind] IN ('hero','banner','notice','article','faq') AND [Slot] IN ('home','search','support','footerIntro','footerTravel','footerHelp','footerAbout','footerCity','footerSocial','footerApp','footerContact') AND [Action] IN ('draft','publish','archive','restore') AND ([EndUtc] IS NULL OR [StartUtc] IS NULL OR [EndUtc]>[StartUtc])");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ContentVersions",
                table: "ContentVersions");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ContentVersions",
                table: "ContentVersions",
                sql: "[Revision]>0 AND [Position] BETWEEN 0 AND 999 AND [Kind] IN ('hero','banner','notice','article','faq') AND [Slot] IN ('home','search','support') AND [Action] IN ('draft','publish','archive','restore') AND ([EndUtc] IS NULL OR [StartUtc] IS NULL OR [EndUtc]>[StartUtc])");
        }
    }
}
