package DataModel;

import DataModel.trafficResolvers.MultipleDirectionTrafficResolver;

import java.util.ArrayList;
import java.util.List;

public class GroupLights{

    private List<MultipleDirectionTrafficResolver> groupLights;

    public GroupLights(ArrayList<MultipleDirectionTrafficResolver> lights){
        groupLights = lights;
    }

    void update(){
        for(MultipleDirectionTrafficResolver resolver: groupLights){
            resolver.update();
        }
    }

    //Lista posiadająca resolvery dla konktretnych świateł

    //Zamienienić w resolverach na rozszerzalną listę, nie statycznie dwie fazy, tylko tyle ile doda się z frontu

    //i traktować tą klasę jako operator na zgrupoaych światłach


}
