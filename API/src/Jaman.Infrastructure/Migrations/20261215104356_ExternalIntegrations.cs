using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ExternalIntegrations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Integrations",
                columns: table => new
                {
                    Service = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Mode = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Enabled = table.Column<bool>(type: "bit", nullable: false),
                    Slot = table.Column<string>(type: "nvarchar(1)", maxLength: 1, nullable: false),
                    TimeoutSeconds = table.Column<int>(type: "int", nullable: false),
                    IntervalMinutes = table.Column<int>(type: "int", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    CheckedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    RetryUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    RotatedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Result = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: false),
                    LatencyMs = table.Column<int>(type: "int", nullable: true),
                    Failures = table.Column<int>(type: "int", nullable: false),
                    ConfigStamp = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Integrations", x => new { x.Service, x.Mode });
                    table.CheckConstraint("CK_Integration", "[Mode] IN ('sandbox','production') AND [Service] IN ('sms','payment','map','storage','push','email') AND [Slot] IN ('A','B') AND [Revision]>0 AND [Failures]>=0 AND [TimeoutSeconds] BETWEEN 1 AND 15 AND [IntervalMinutes] BETWEEN 5 AND 1440");
                });

            migrationBuilder.CreateTable(
                name: "IntegrationEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Service = table.Column<string>(type: "nvarchar(16)", nullable: false),
                    Mode = table.Column<string>(type: "nvarchar(16)", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    ActorId = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    Action = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Result = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: false),
                    Slot = table.Column<string>(type: "nvarchar(1)", maxLength: 1, nullable: false),
                    LatencyMs = table.Column<int>(type: "int", nullable: true),
                    AtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationEvents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_IntegrationEvents_Integrations_Service_Mode",
                        columns: x => new { x.Service, x.Mode },
                        principalTable: "Integrations",
                        principalColumns: new[] { "Service", "Mode" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_IntegrationEvents_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationEvents_ActorId",
                table: "IntegrationEvents",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationEvents_Service_Mode_Revision",
                table: "IntegrationEvents",
                columns: new[] { "Service", "Mode", "Revision" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "IntegrationEvents");

            migrationBuilder.DropTable(
                name: "Integrations");
        }
    }
}
