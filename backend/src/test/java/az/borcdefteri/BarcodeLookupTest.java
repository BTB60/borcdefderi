package az.borcdefteri;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Scanner lookups (kassa, mobile): the same code as EAN-13 / UPC-A / GTIN-14. */
class BarcodeLookupTest extends IntegrationTestBase {

    private void product(String token, String name, String barcode) throws Exception {
        post(token, "/api/products", Map.of("name", name, "purchasePrice", "1.00", "salePrice", "2.00", "barcode", barcode))
                .andExpect(status().isCreated());
    }

    @Test
    void findsTheSameCodeWithOrWithoutLeadingZeros() throws Exception {
        String owner = register("Barkod Mağaza");
        activateSubscription(owner, "MONTHLY");
        product(owner, "Kola", "0049000006346"); // EAN-13 of a UPC-A code
        product(owner, "Su", "4760000000059");

        // UPC-A scanner output (12 digits) finds the EAN-13 stored with a 0 in front, and GTIN-14 too
        get(owner, "/api/products/by-code/049000006346").andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Kola"));
        get(owner, "/api/products/by-code/00049000006346").andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Kola"));
        // a stored code without the 0, scanned as EAN-13 with it
        get(owner, "/api/products/by-code/04760000000059").andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Su"));
        // short internal codes are not matched loosely
        get(owner, "/api/products/by-code/0006346").andExpect(status().isNotFound());
    }
}
